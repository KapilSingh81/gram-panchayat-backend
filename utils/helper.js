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
