// model/spocMasterModel.js
import { DataTypes } from "sequelize";
import bcrypt from "bcryptjs";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import stateModel from "./stateModel.js";
import districtModel from "./districtModel.js";
import subDistrictModel from "./subDistrictModel.js";
import blockModel from "./blockModel.js";
import gramPanchayatModel from "./gramPanchayatModel.js";
import { encryptPii, decryptPii } from "../utils/helper.js";

export const SPOC_TYPES = ["SINGLE", "MULTIPLE"];

const spocMasterModel = dbConnect.define("spoc_master", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    username: {
        type: DataTypes.STRING(100),
        allowNull: false,
    },
    email: {
        type: DataTypes.STRING(150),
        allowNull: false,
        validate: { isEmail: true },
    },
    password: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    fullName: {
        type: DataTypes.STRING(150),
        allowNull: false,
    },
    phoneNumber: {
        type: DataTypes.STRING(255),
        allowNull: false,
        get() {
            return decryptPii(this.getDataValue("phoneNumber"));
        },
    },
    spocType: {
        type: DataTypes.ENUM(...SPOC_TYPES),
        allowNull: false,
        defaultValue: "SINGLE",
    },
    stateId: { type: DataTypes.UUID, allowNull: true },
    districtId: { type: DataTypes.UUID, allowNull: true },
    subDistrictId: { type: DataTypes.UUID, allowNull: true },
    blockId: { type: DataTypes.UUID, allowNull: true },
    gramPanchayatId: { type: DataTypes.UUID, allowNull: true },
    villageIds: {
        type: DataTypes.ARRAY(DataTypes.UUID),
        allowNull: false,
        defaultValue: [],
    },

    status: {
        type: DataTypes.BOOLEAN,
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
    tableName: "spoc_master",
    timestamps: true,
    defaultScope: { attributes: { exclude: ["password"] } },
    scopes: { withPassword: {} },
    indexes: [
        { unique: true, fields: ["username"], where: { is_deleted: false } },
        { unique: true, fields: ["email"], where: { is_deleted: false } },
        { fields: ["gramPanchayatId"] },
        { using: "GIN", fields: ["villageIds"] }, 
    ],
});

const hashPassword = async (spoc) => {
    if (spoc.changed("password")) {
        spoc.password = await bcrypt.hash(spoc.password, 10);
    }
};

const protectSpocPii = (spoc) => {
    if (spoc.changed("phoneNumber")) {
        const plain = decryptPii(spoc.getDataValue("phoneNumber"));
        spoc.setDataValue("phoneNumber", encryptPii(plain));
    }
};

spocMasterModel.beforeCreate(hashPassword);
spocMasterModel.beforeUpdate(hashPassword);
spocMasterModel.beforeCreate(protectSpocPii);
spocMasterModel.beforeUpdate(protectSpocPii);

spocMasterModel.belongsTo(stateModel, { foreignKey: "stateId", as: "state" });
spocMasterModel.belongsTo(districtModel, { foreignKey: "districtId", as: "district" });
spocMasterModel.belongsTo(subDistrictModel, { foreignKey: "subDistrictId", as: "subDistrict" });
spocMasterModel.belongsTo(blockModel, { foreignKey: "blockId", as: "block" });
spocMasterModel.belongsTo(gramPanchayatModel, { foreignKey: "gramPanchayatId", as: "gramPanchayat" });

export default spocMasterModel;