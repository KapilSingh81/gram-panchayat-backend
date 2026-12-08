import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import { jsonArrayField } from "../utils/helper.js";

const customerModel = dbConnect.define(
    "customers",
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
        fullName: {
            type: DataTypes.STRING(150),
            allowNull: true,
        },
        email: {
            type: DataTypes.STRING(150),
            allowNull: true,
        },
        addresses: jsonArrayField("addresses"),
        status: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
        },
        is_deleted: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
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
        tableName: "customers",
        timestamps: true,
        indexes: [
            { unique: true, fields: ["phoneNumber"], where: { is_deleted: false } },
        ],
    }
);

export default customerModel;
