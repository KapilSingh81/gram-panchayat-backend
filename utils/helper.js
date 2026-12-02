import { DataTypes } from "sequelize";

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