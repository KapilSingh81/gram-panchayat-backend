// middleware/uploadMiddleware.js
import multer from "multer";
import path from "path";
import fs from "fs";
import { randomUUID } from "crypto";
import ResponseService from "../utils/httpService.js";

const UPLOAD_DIR = "uploads/villagers";
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const PROFILE_UPLOAD_DIR = "uploads/profiles";
fs.mkdirSync(PROFILE_UPLOAD_DIR, { recursive: true });

const IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp"];

const ALLOWED = {
    photograph: IMAGE_EXTS,
    profileImage: IMAGE_EXTS,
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
    { name: "profileImage", maxCount: 1 },
    { name: "documentFile", maxCount: 1 },
]);

export const uploadVillagerFiles = (req, res, next) =>
    upload(req, res, (err) => (err ? ResponseService.badRequest(res, err.message) : next()));

const profileUpload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, PROFILE_UPLOAD_DIR),
        filename: (req, file, cb) =>
            cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
    }),
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!IMAGE_EXTS.includes(ext)) {
            return cb(new Error("Profile image must be jpg, jpeg, png, or webp"));
        }
        cb(null, true);
    },
    limits: { fileSize: 5 * 1024 * 1024 },
}).fields([
    { name: "photograph", maxCount: 1 },
    { name: "profileImage", maxCount: 1 },
]);

export const uploadProfileImage = (req, res, next) =>
    profileUpload(req, res, (err) => (err ? ResponseService.badRequest(res, err.message) : next()));

const CROP_UPLOAD_DIR = "uploads/crops";
fs.mkdirSync(CROP_UPLOAD_DIR, { recursive: true });
const CROP_IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp"];

const cropUpload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, CROP_UPLOAD_DIR),
        filename: (req, file, cb) =>
            cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
    }),
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!CROP_IMAGE_EXTS.includes(ext)) {
            return cb(new Error("Crop images must be jpg, jpeg, png, or webp"));
        }
        cb(null, true);
    },
    limits: { fileSize: 5 * 1024 * 1024 },
}).array("images", 5);

export const uploadCropImages = (req, res, next) =>
    cropUpload(req, res, (err) => (err ? ResponseService.badRequest(res, err.message) : next()));
