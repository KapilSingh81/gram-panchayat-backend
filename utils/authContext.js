import userModel from "../model/userModel.js";
import { roleModel } from "../model/roleModel.js";
import ResponseService from "./httpService.js";

/**
 * Loads the authenticated user with role metadata and normalizes role flags.
 * Returns either { user, roleName, roleKey, isAdmin, isSpoc, spocVillageIds } or { sent: true } after sending an error response.
 */
export const requireAuthContext = async (req, res) => {
    const user = await userModel.findOne({
        where: { id: req.userId, is_deleted: false },
        include: [{ model: roleModel, as: "role", attributes: ["id", "name"] }],
    });

    if (!user) {
        ResponseService.unauthorized(res, "Unauthorized - User not found");
        return null;
    }
    if (user.status === false) {
        ResponseService.forbidden(res, "Your account is inactive. Please contact the administrator");
        return null;
    }

    const roleName = user.role?.name || "";
    const roleKey = roleName.trim().toLowerCase();
    const spocVillageIds = Array.isArray(user.villageIds) ? user.villageIds : [];

    return {
        user,
        roleName,
        roleKey,
        isAdmin: roleKey === "admin",
        isSpoc: roleKey === "spoc",
        isVillager: roleKey === "villager",
        spocVillageIds,
    };
};
