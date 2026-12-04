import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import countryModel from "./countryModel.js";
import { toIST } from "../utils/dateFormate.js";

const stateModel = dbConnect.define("state_master", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    countryId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    stateName: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    state_code: {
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
        tableName: "state_master",
        timestamps: true,
        defaultScope: { attributes: { exclude: ["geojson"] } },
        scopes: { withGeojson: {} },
    }
);

stateModel.belongsTo(countryModel, { foreignKey: "countryId", as: "country" });
countryModel.hasMany(stateModel, { foreignKey: "countryId", as: "states" });

export default stateModel;