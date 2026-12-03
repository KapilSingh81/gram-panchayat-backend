import { DataTypes } from "sequelize";
import crypto from "crypto";

export const jsonArrayField = (field) => ({
    type: DataTypes.TEXT,
    allowNull: false,
    defaultValue: "[]",
    get() {
        const raw = this.getDataValue(field);
        try { return raw ? JSON.parse(raw) : []; } catch { return []; }
    },
    set(value) {
        this.setDataValue(field, JSON.stringify(Array.isArray(value) ? value : []));
    },
});

export const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const ENCRYPTION_PREFIX = "enc:v1:";

const getDerivedKey = (envVarName, info) => {
    const raw = process.env[envVarName] || process.env.PII_ENCRYPTION_KEY || process.env.JWT_SECRET;
    if (!raw) {
        throw new Error(`${envVarName} (or PII_ENCRYPTION_KEY / JWT_SECRET) must be set`);
    }
    return Buffer.from(
        crypto.hkdfSync(
            "sha256",
            Buffer.from(raw, "utf8"),
            Buffer.from("gram-panchayat-dpdp-v1", "utf8"),
            Buffer.from(info, "utf8"),
            32
        )
    );
};

/**
 * Encrypts sensitive PII (AES-256-GCM) for storage at rest.
 */
export const encryptPii = (value) => {
    if (value === undefined || value === null) return value;
    const str = String(value).trim();
    if (!str) return null;
    if (str.startsWith(ENCRYPTION_PREFIX)) return str;

    const key = getDerivedKey("PII_ENCRYPTION_KEY", "pii-aes-256-gcm");
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(str, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${ENCRYPTION_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

/**
 * Decrypts AES-256-GCM encrypted PII; returns non-encrypted legacy values as-is.
 */
export const decryptPii = (value) => {
    if (value === undefined || value === null) return value;
    const str = String(value);
    if (!str.startsWith(ENCRYPTION_PREFIX)) return value;

    const parts = str.slice(ENCRYPTION_PREFIX.length).split(":");
    if (parts.length !== 3) return value;

    const [ivHex, tagHex, dataHex] = parts;
    const key = getDerivedKey("PII_ENCRYPTION_KEY", "pii-aes-256-gcm");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, "hex")),
        decipher.final(),
    ]);
    return decrypted.toString("utf8");
};

/**
 * Computes a deterministic HMAC-SHA256 blind index for exact/unique lookups on encrypted PII.
 */
export const hashPii = (value) => {
    if (value === undefined || value === null) return null;
    const str = String(value).trim();
    if (!str) return null;
    const key = getDerivedKey("PII_HASH_SECRET", "pii-hmac-sha256");
    return crypto.createHmac("sha256", key).update(str).digest("hex");
};

/**
 * Masks all leading characters except the trailing `visibleDigits` with "x".
 */
export const maskSensitiveValue = (value, visibleDigits) => {
    if (value === undefined || value === null) return value;
    const str = String(value).trim();
    if (!str || str.length <= visibleDigits) return str;
    return `${"x".repeat(str.length - visibleDigits)}${str.slice(-visibleDigits)}`;
};

export const maskPhone = (phone) => maskSensitiveValue(phone, 3);
export const maskAadhar = (aadhar) => maskSensitiveValue(aadhar, 4);

/**
 * Masks phoneNumber and aadharNumber on a plain user/SPOC object for API responses.
 */
export const maskUserSensitiveFields = (user) => {
    if (!user) return user;
    const masked = { ...user };
    if (masked.phoneNumber) masked.phoneNumber = maskPhone(masked.phoneNumber);
    if (masked.aadharNumber) masked.aadharNumber = maskAadhar(masked.aadharNumber);
    return masked;
};
