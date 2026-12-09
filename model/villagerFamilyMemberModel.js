import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import userModel, { GENDERS } from "./userModel.js";

const villagerFamilyMemberModel = dbConnect.define(
    "villager_family_members",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
            allowNull: false,
        },
        villagerId: {
            type: DataTypes.UUID,
            allowNull: false,
        },
        name: {
            type: DataTypes.STRING(150),
            allowNull: false,
        },
        relation: {
            type: DataTypes.STRING(80),
            allowNull: false,
        },
        age: {
            type: DataTypes.INTEGER,
            allowNull: false,
        },
        gender: {
            type: DataTypes.ENUM(...GENDERS),
            allowNull: true,
        },
        isInVillage: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
        },
        currentLocation: {
            type: DataTypes.STRING(200),
            allowNull: true,
        },
        occupation: {
            type: DataTypes.STRING(120),
            allowNull: true,
        },
        education: {
            type: DataTypes.STRING(100),
            allowNull: true,
        },
        phoneNumber: {
            type: DataTypes.STRING(20),
            allowNull: true,
        },
        notes: {
            type: DataTypes.TEXT,
            allowNull: true,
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
        tableName: "villager_family_members",
        timestamps: true,
        indexes: [
            { fields: ["villagerId"] },
            { fields: ["isInVillage"] },
        ],
    }
);

villagerFamilyMemberModel.belongsTo(userModel, { foreignKey: "villagerId", as: "villager" });
userModel.hasMany(villagerFamilyMemberModel, { foreignKey: "villagerId", as: "familyMembers" });

export default villagerFamilyMemberModel;
