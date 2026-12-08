import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";

const customerOtpModel = dbConnect.define(
    "customer_otps",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
            allowNull: false,
        },
        phoneNumber: {
            type: DataTypes.STRING(20),
            allowNull: false,
        },
        otpHash: {
            type: DataTypes.STRING(128),
            allowNull: false,
        },
        expiresAt: {
            type: DataTypes.DATE,
            allowNull: false,
        },
        verified: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },
        attempts: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
        },
        createdAt: {
            type: DataTypes.DATE,
            get() {
                return toIST(this.getDataValue("createdAt"));
            },
        },
        updatedAt: {
            type: DataTypes.DATE,
            get() {
                return toIST(this.getDataValue("updatedAt"));
            },
        },
    },
    {
        tableName: "customer_otps",
        timestamps: true,
        indexes: [{ fields: ["phoneNumber", "verified"] }],
    }
);

export default customerOtpModel;
