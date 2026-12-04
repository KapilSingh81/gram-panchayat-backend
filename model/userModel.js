import { DataTypes } from "sequelize";
import bcrypt from "bcrypt";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import { roleModel } from "./roleModel.js";
import stateModel from "./stateModel.js";
import districtModel from "./districtModel.js";
import subDistrictModel from "./subDistrictModel.js";
import blockModel from "./blockModel.js";
import gramPanchayatModel from "./gramPanchayatModel.js";
import villageMasterModel from "./villageMasterModel.js";
import { encryptPii, decryptPii, hashPii } from "../utils/helper.js";

export const SPOC_TYPES = ["SINGLE", "MULTIPLE"];
export const GENDERS = ["MALE", "FEMALE", "OTHER"];

export const userModel = dbConnect.define("user_master", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    roleId: {
        type: DataTypes.UUID,
        allowNull: false,
    },

    // ---- Common (all roles) ----
    fullName: {
        type: DataTypes.STRING(150),
        allowNull: false,
    },
    email: {
        type: DataTypes.STRING(150),
        allowNull: true, 
        validate: { isEmail: true },
        set(value) {
            this.setDataValue("email", value ? value.trim().toLowerCase() : null);
        },
    },
    username: {
        type: DataTypes.STRING(100),
        allowNull: true,
    },
    password: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    phoneNumber: {
        type: DataTypes.STRING(255),
        allowNull: false,
        get() {
            return decryptPii(this.getDataValue("phoneNumber"));
        },
    },

    // ---- Location (SPOC, Stakeholder (state/district only), Villager) ----
    stateId: { type: DataTypes.UUID, allowNull: true },
    districtId: { type: DataTypes.UUID, allowNull: true },
    subDistrictId: { type: DataTypes.UUID, allowNull: true },
    blockId: { type: DataTypes.UUID, allowNull: true },
    gramPanchayatId: { type: DataTypes.UUID, allowNull: true },
    villageId: { type: DataTypes.UUID, allowNull: true }, 

    // ---- SPOC ----
    spocType: {
        type: DataTypes.ENUM(...SPOC_TYPES),
        allowNull: true,
    },
    villageIds: {
        type: DataTypes.ARRAY(DataTypes.UUID), 
        allowNull: false,
        defaultValue: [],
    },

    organization: { type: DataTypes.STRING(200), allowNull: true },
    designation: { type: DataTypes.STRING(150), allowNull: true },

    villagerCode: { type: DataTypes.STRING(50), allowNull: true }, 
    firstName: { type: DataTypes.STRING(100), allowNull: true },
    lastName: { type: DataTypes.STRING(100), allowNull: true },
    fatherHusbandName: { type: DataTypes.STRING(150), allowNull: true },
    gender: { type: DataTypes.ENUM(...GENDERS), allowNull: true },
    dateOfBirth: { type: DataTypes.DATEONLY, allowNull: true },
    age: { type: DataTypes.INTEGER, allowNull: true },
    religion: { type: DataTypes.STRING(100), allowNull: true },
    category: { type: DataTypes.STRING(50), allowNull: true },
    caste: { type: DataTypes.STRING(100), allowNull: true },
    aadharNumber: {
        type: DataTypes.STRING(255),
        allowNull: true,
        get() {
            return decryptPii(this.getDataValue("aadharNumber"));
        },
    },
    aadharHash: { type: DataTypes.STRING(64), allowNull: true },
    voterId: { type: DataTypes.STRING(20), allowNull: true },
    address: { type: DataTypes.TEXT, allowNull: true },
    khasraNumber: { type: DataTypes.STRING(100), allowNull: true },
    photograph: { type: DataTypes.STRING(500), allowNull: true }, // file path / url
    documentType: { type: DataTypes.STRING(50), allowNull: true },
    documentFile: { type: DataTypes.STRING(500), allowNull: true }, // file path / url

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
    tableName: "user_master",
    timestamps: true,
    defaultScope: { attributes: { exclude: ["password", "aadharHash"] } },
    scopes: { withPassword: { attributes: { exclude: ["aadharHash"] } } },
    indexes: [
        { unique: true, fields: ["email"], where: { is_deleted: false } },
        { unique: true, fields: ["username"], where: { is_deleted: false } },
        { unique: true, fields: ["aadharHash"], where: { is_deleted: false } },
        { unique: true, fields: ["villagerCode"], where: { is_deleted: false } },
        { fields: ["roleId"] },
        { fields: ["villageId"] },
        { fields: ["gramPanchayatId"] },
        { using: "GIN", fields: ["villageIds"] },
    ],
});

const hashPassword = async (user) => {
    if (user.changed("password")) {
        user.password = await bcrypt.hash(user.password, 10);
    }
};

const protectUserPii = (user) => {
    if (user.changed("phoneNumber")) {
        const plain = decryptPii(user.getDataValue("phoneNumber"));
        user.setDataValue("phoneNumber", encryptPii(plain));
    }
    if (user.changed("aadharNumber")) {
        const raw = user.getDataValue("aadharNumber");
        if (raw) {
            const plain = decryptPii(raw);
            user.setDataValue("aadharHash", hashPii(plain));
            user.setDataValue("aadharNumber", encryptPii(plain));
        } else {
            user.setDataValue("aadharHash", null);
            user.setDataValue("aadharNumber", null);
        }
    }
};

userModel.beforeCreate(hashPassword);
userModel.beforeUpdate(hashPassword);
userModel.beforeCreate(protectUserPii);
userModel.beforeUpdate(protectUserPii);

userModel.belongsTo(roleModel, { foreignKey: "roleId", as: "role" });
roleModel.hasMany(userModel, { foreignKey: "roleId", as: "users" });

userModel.belongsTo(stateModel, { foreignKey: "stateId", as: "state" });
userModel.belongsTo(districtModel, { foreignKey: "districtId", as: "district" });
userModel.belongsTo(subDistrictModel, { foreignKey: "subDistrictId", as: "subDistrict" });
userModel.belongsTo(blockModel, { foreignKey: "blockId", as: "block" });
userModel.belongsTo(gramPanchayatModel, { foreignKey: "gramPanchayatId", as: "gramPanchayat" });
userModel.belongsTo(villageMasterModel, { foreignKey: "villageId", as: "village" });

export default userModel;