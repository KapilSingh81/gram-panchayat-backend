import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import userModel from "./userModel.js";
import villageMasterModel from "./villageMasterModel.js";
import gramPanchayatModel from "./gramPanchayatModel.js";
import blockModel from "./blockModel.js";
import subDistrictModel from "./subDistrictModel.js";
import districtModel from "./districtModel.js";
import stateModel from "./stateModel.js";

const villagerFieldModel = dbConnect.define(
    "villager_fields",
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
        stateId: { type: DataTypes.UUID, allowNull: true },
        districtId: { type: DataTypes.UUID, allowNull: true },
        subDistrictId: { type: DataTypes.UUID, allowNull: true },
        blockId: { type: DataTypes.UUID, allowNull: true },
        gramPanchayatId: { type: DataTypes.UUID, allowNull: true },
        villageId: { type: DataTypes.UUID, allowNull: true },
        plot_no: {
            type: DataTypes.STRING(100),
            allowNull: false,
        },
        khata_no: {
            type: DataTypes.STRING(100),
            allowNull: false,
        },
        area_hectare: {
            type: DataTypes.DECIMAL(12, 4),
            allowNull: false,
            defaultValue: 0,
            get() {
                const v = this.getDataValue("area_hectare");
                return v === null || v === undefined ? 0 : Number(v);
            },
        },
        owner_name: {
            type: DataTypes.STRING(150),
            allowNull: false,
        },
        guardian_name: {
            type: DataTypes.STRING(150),
            allowNull: false,
        },
        residence: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        geojson: {
            type: DataTypes.JSONB,
            allowNull: false,
        },
        isActive: {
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
        tableName: "villager_fields",
        timestamps: true,
        indexes: [
            { fields: ["villagerId"] },
            { fields: ["villageId"] },
            { fields: ["plot_no"] },
            { fields: ["khata_no"] },
        ],
    }
);

villagerFieldModel.belongsTo(userModel, { foreignKey: "villagerId", as: "villager" });
userModel.hasMany(villagerFieldModel, { foreignKey: "villagerId", as: "fields" });

villagerFieldModel.belongsTo(villageMasterModel, { foreignKey: "villageId", as: "village" });
villagerFieldModel.belongsTo(gramPanchayatModel, { foreignKey: "gramPanchayatId", as: "gramPanchayat" });
villagerFieldModel.belongsTo(blockModel, { foreignKey: "blockId", as: "block" });
villagerFieldModel.belongsTo(subDistrictModel, { foreignKey: "subDistrictId", as: "subDistrict" });
villagerFieldModel.belongsTo(districtModel, { foreignKey: "districtId", as: "district" });
villagerFieldModel.belongsTo(stateModel, { foreignKey: "stateId", as: "state" });

export default villagerFieldModel;
