import fs from "fs";
import path from "path";

export const IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp"];
export const DOCUMENT_EXTS = [".jpg", ".jpeg", ".png", ".pdf"];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const MIME_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
};

const CANONICAL_MIME = {
    "image/jpg": "image/jpeg",
};

const EXT_TO_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
};

const DATA_URI_REGEX = /^data:([a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+);base64,([\s\S]+)$/;

const hasValidMagicBytes = (buf, ext) => {
    if (ext === ".jpg" || ext === ".jpeg") {
        return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (ext === ".png") {
        return (
            buf.length >= 8 &&
            buf[0] === 0x89 &&
            buf[1] === 0x50 &&
            buf[2] === 0x4e &&
            buf[3] === 0x47 &&
            buf[4] === 0x0d &&
            buf[5] === 0x0a &&
            buf[6] === 0x1a &&
            buf[7] === 0x0a
        );
    }
    if (ext === ".webp") {
        return (
            buf.length >= 12 &&
            buf.subarray(0, 4).toString("ascii") === "RIFF" &&
            buf.subarray(8, 12).toString("ascii") === "WEBP"
        );
    }
    if (ext === ".pdf") {
        return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
    }
    return false;
};

export const isBase64DataUri = (value) =>
    typeof value === "string" && value.trim().toLowerCase().startsWith("data:");

/**
 * Validates and normalizes an incoming Base64 data URI for direct DB storage.
 * Returns `{ dataUri, mime, size }` on success or `{ error }` on validation failure.
 */
export const normalizeBase64DataUri = (
    dataUri,
    { allowedExts = IMAGE_EXTS, maxBytes = MAX_UPLOAD_BYTES, fieldName = "file" } = {}
) => {
    if (typeof dataUri !== "string" || !dataUri.trim()) {
        return { error: `Invalid Base64 data for ${fieldName}` };
    }

    const match = dataUri.trim().match(DATA_URI_REGEX);
    if (!match) {
        return { error: `${fieldName} must be a valid Base64 data URI (data:<mime>;base64,...)` };
    }

    const rawMime = match[1].toLowerCase();
    const ext = MIME_TO_EXT[rawMime];
    if (!ext || !allowedExts.includes(ext)) {
        const readableExts = allowedExts.map((e) => e.replace(/^\./, "")).join(", ");
        return { error: `Invalid file type for ${fieldName}. Allowed: ${readableExts}` };
    }

    const cleanBase64 = match[2].replace(/\s+/g, "");
    if (!cleanBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64) || cleanBase64.length % 4 === 1) {
        return { error: `Corrupted Base64 encoding for ${fieldName}` };
    }

    const buffer = Buffer.from(cleanBase64, "base64");
    if (buffer.length === 0) {
        return { error: `Empty file payload for ${fieldName}` };
    }
    if (buffer.length > maxBytes) {
        const maxMb = Math.round(maxBytes / (1024 * 1024));
        return { error: `${fieldName} exceeds maximum allowed size of ${maxMb}MB` };
    }
    if (!hasValidMagicBytes(buffer, ext)) {
        return { error: `${fieldName} file content does not match declared MIME type (${rawMime})` };
    }

    const normalizedMime = CANONICAL_MIME[rawMime] || rawMime;
    return {
        dataUri: `data:${normalizedMime};base64,${cleanBase64}`,
        mime: normalizedMime,
        size: buffer.length,
    };
};

/**
 * Converts a stored media value into a Base64 data URI for API responses.
 * - Base64 data URIs are returned directly.
 * - Legacy `/uploads/...` disk paths are converted from disk if present, else `null`.
 */
export const resolveStoredMediaToBase64 = (value) => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (isBase64DataUri(trimmed)) return trimmed;

    const rel = trimmed.replace(/^\/+/, "");
    if (rel.startsWith("uploads/")) {
        const uploadsRoot = path.resolve(process.cwd(), "uploads");
        const resolved = path.resolve(process.cwd(), rel);
        if (!resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
            return null;
        }
        try {
            const ext = path.extname(resolved).toLowerCase();
            const mime = EXT_TO_MIME[ext];
            if (!mime) return null;
            const buf = fs.readFileSync(resolved);
            if (!buf.length) return null;
            return `data:${mime};base64,${buf.toString("base64")}`;
        } catch {
            return null;
        }
    }

    return null;
};

export const normalizeUserMediaFields = (userObj) => {
    if (!userObj || typeof userObj !== "object") return userObj;
    const next = { ...userObj };
    if ("photograph" in next) {
        next.photograph = resolveStoredMediaToBase64(next.photograph);
    }
    if ("documentFile" in next) {
        next.documentFile = resolveStoredMediaToBase64(next.documentFile);
    }
    return next;
};

export const normalizeImageArrayToBase64 = (images) => {
    if (!Array.isArray(images)) return [];
    return images.map(resolveStoredMediaToBase64).filter(Boolean);
};

/**
 * Ensures PostgreSQL columns storing Base64 strings use TEXT (not VARCHAR(500))
 * and backfills any legacy `/uploads/...` files found on disk into Base64 data URIs.
 */
export const ensureBase64StorageSchema = async (dbConnect) => {
    const [cols] = await dbConnect.query(`
        SELECT table_name, column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (
            (table_name = 'user_master' AND column_name IN ('photograph', 'documentFile'))
            OR (table_name = 'crop_order_items' AND column_name = 'productImage')
          );
    `);

    for (const col of cols) {
        if (String(col.data_type).toLowerCase() !== "text") {
            await dbConnect.query(
                `ALTER TABLE "${col.table_name}" ALTER COLUMN "${col.column_name}" TYPE TEXT;`
            );
        }
    }

    // Backfill legacy /uploads/... paths in user_master when disk files exist
    const [legacyUsers] = await dbConnect.query(`
        SELECT id, photograph, "documentFile"
        FROM user_master
        WHERE (photograph LIKE '/uploads/%' OR "documentFile" LIKE '/uploads/%');
    `);
    for (const row of legacyUsers) {
        const nextPhoto = row.photograph?.startsWith("/uploads/")
            ? resolveStoredMediaToBase64(row.photograph)
            : row.photograph;
        const nextDoc = row.documentFile?.startsWith("/uploads/")
            ? resolveStoredMediaToBase64(row.documentFile)
            : row.documentFile;
        if (nextPhoto !== row.photograph || nextDoc !== row.documentFile) {
            await dbConnect.query(
                `UPDATE user_master SET photograph = :photo, "documentFile" = :doc WHERE id = :id;`,
                { replacements: { id: row.id, photo: nextPhoto, doc: nextDoc } }
            );
        }
    }

    // Backfill legacy /uploads/... paths in crop_products when disk files exist
    const [legacyProducts] = await dbConnect.query(`
        SELECT id, images
        FROM crop_products
        WHERE images LIKE '%/uploads/%';
    `);
    for (const row of legacyProducts) {
        let arr = [];
        try {
            arr = row.images ? JSON.parse(row.images) : [];
        } catch {
            arr = [];
        }
        const converted = normalizeImageArrayToBase64(arr);
        const serialized = JSON.stringify(converted);
        if (serialized !== row.images) {
            await dbConnect.query(
                `UPDATE crop_products SET images = :images WHERE id = :id;`,
                { replacements: { id: row.id, images: serialized } }
            );
        }
    }

    // Backfill legacy /uploads/... paths in crop_order_items when disk files exist
    const [legacyOrderItems] = await dbConnect.query(`
        SELECT id, "productImage"
        FROM crop_order_items
        WHERE "productImage" LIKE '/uploads/%';
    `);
    for (const row of legacyOrderItems) {
        const nextImg = resolveStoredMediaToBase64(row.productImage);
        if (nextImg !== row.productImage) {
            await dbConnect.query(
                `UPDATE crop_order_items SET "productImage" = :img WHERE id = :id;`,
                { replacements: { id: row.id, img: nextImg } }
            );
        }
    }
};
