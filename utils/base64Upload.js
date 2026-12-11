import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";

export const PROFILE_UPLOAD_DIR = "uploads/profiles";
export const VILLAGER_UPLOAD_DIR = "uploads/villagers";
export const CROP_UPLOAD_DIR = "uploads/crops";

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
 * Validates and persists a Base64 data URI to disk under `targetDir`.
 * Returns `{ storedPath, fsPath }` on success or `{ error }` on validation failure.
 */
export const saveBase64File = (
    dataUri,
    { targetDir, allowedExts = IMAGE_EXTS, maxBytes = MAX_UPLOAD_BYTES, fieldName = "file" } = {}
) => {
    if (typeof dataUri !== "string" || !dataUri.trim()) {
        return { error: `Invalid Base64 data for ${fieldName}` };
    }

    const match = dataUri.trim().match(DATA_URI_REGEX);
    if (!match) {
        return { error: `${fieldName} must be a valid Base64 data URI (data:<mime>;base64,...)` };
    }

    const mime = match[1].toLowerCase();
    const ext = MIME_TO_EXT[mime];
    if (!ext || !allowedExts.includes(ext)) {
        const readableExts = allowedExts.map((e) => e.replace(/^\./, "")).join(", ");
        return { error: `Invalid file type for ${fieldName}. Allowed: ${readableExts}` };
    }

    const cleanBase64 = match[2].replace(/\s+/g, "");
    if (!cleanBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64) || cleanBase64.length % 4 !== 0) {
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
        return { error: `${fieldName} file content does not match declared MIME type (${mime})` };
    }

    fs.mkdirSync(targetDir, { recursive: true });
    const filename = `${randomUUID()}${ext}`;
    const fsPath = path.join(targetDir, filename);
    fs.writeFileSync(fsPath, buffer);

    const storedPath = `/${fsPath.replace(/\\/g, "/")}`;
    return { storedPath, fsPath };
};

export const removeStoredFile = (storedPath) => {
    if (!storedPath || typeof storedPath !== "string") return;
    const trimmed = storedPath.trim().replace(/^\/+/, "");
    if (!trimmed.startsWith("uploads/")) return;
    const uploadsRoot = path.resolve(process.cwd(), "uploads");
    const resolved = path.resolve(process.cwd(), trimmed);
    if (!resolved.startsWith(uploadsRoot + path.sep)) return;
    try {
        fs.unlinkSync(resolved);
    } catch {
        // Ignore missing/already-removed files during cleanup
    }
};

export const cleanupSavedFiles = (storedPaths) => {
    if (!Array.isArray(storedPaths)) return;
    storedPaths.forEach(removeStoredFile);
};
