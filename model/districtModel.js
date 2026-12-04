import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import stateModel from "./stateModel.js";

const districtModel = dbConnect.define("district_master", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    stateId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    district_code: {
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
    tableName: "district_master",
    timestamps: true,
    defaultScope: { attributes: { exclude: ["geojson"] } },
    scopes: { withGeojson: {} },
});

districtModel.belongsTo(stateModel, { foreignKey: "stateId", as: "state" });
stateModel.hasMany(districtModel, { foreignKey: "stateId", as: "districts" });

export default districtModel;