import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";

export const revokedTokenModel = dbConnect.define("revoked_token", {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true, allowNull: false },
    token_hash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    user_id: { type: DataTypes.UUID, allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    createdAt: {
        type: DataTypes.DATE,
        get() {
            return toIST(this.getDataValue('createdAt'));
        },
    },
    updatedAt: {
        type: DataTypes.DATE,
        get() {
            return toIST(this.getDataValue('updatedAt'));
        },
    },
}, {
    tableName: "revoked_token",
    timestamps: true,
});