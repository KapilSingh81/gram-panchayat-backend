// middleware/uploadMiddleware.js
import multer from "multer";
import path from "path";
import fs from "fs";
import { randomUUID } from "crypto";
import ResponseService from "../utils/httpService.js";

const UPLOAD_DIR = "uploads/villagers";
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED = {
    photograph: [".jpg", ".jpeg", ".png", ".webp"],
    documentFile: [".jpg", ".jpeg", ".png", ".pdf"],
};

const upload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, UPLOAD_DIR),
        filename: (req, file, cb) =>
            cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
    }),
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!ALLOWED[file.fieldname]?.includes(ext)) {
            return cb(new Error(`Invalid file type for ${file.fieldname}`));
        }
        cb(null, true);
    },
    limits: { fileSize: 5 * 1024 * 1024 },
}).fields([
    { name: "photograph", maxCount: 1 },
    { name: "documentFile", maxCount: 1 },
]);

export const uploadVillagerFiles = (req, res, next) =>
    upload(req, res, (err) => (err ? ResponseService.badRequest(res, err.message) : next()));