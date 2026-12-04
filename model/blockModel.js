import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import subDistrictModel from "./subDistrictModel.js";

const blockModel = dbConnect.define("block_master", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    block_code: {
        type: DataTypes.STRING,
        allowNull: true,
    },
    subDistrictId: {
        type: DataTypes.UUID,
        allowNull: false,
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
    tableName: "block_master",
    timestamps: true,
    defaultScope: { attributes: { exclude: ["geojson"] } },
    scopes: { withGeojson: {} },
});

blockModel.belongsTo(subDistrictModel, { foreignKey: "subDistrictId", as: "subDistrict" });
subDistrictModel.hasMany(blockModel, { foreignKey: "subDistrictId", as: "blocks" });

export default blockModel;