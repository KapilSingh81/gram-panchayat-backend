import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import districtModel from "./districtModel.js";

const subDistrictModel = dbConnect.define("sub_district_master", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    districtId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    sub_district_code: {
        type: DataTypes.STRING,
        allowNull: true,
    },
    geojson: {
        type: DataTypes.JSONB,
        allowNull: true,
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
            return toIST(this.getDataValue('createdAt'));
        },
    },
    updatedAt: {
        type: DataTypes.DATE,
        get() {
            return toIST(this.getDataValue('updatedAt'));
        },
    },
},
{
    tableName: "sub_district_master",
    timestamps: true,
    defaultScope: { attributes: { exclude: ["geojson"] } },
    scopes: { withGeojson: {} },
});

subDistrictModel.belongsTo(districtModel, { foreignKey: "districtId", as: "district" });
districtModel.hasMany(subDistrictModel, { foreignKey: "districtId", as: "subDistricts" });

export default subDistrictModel;