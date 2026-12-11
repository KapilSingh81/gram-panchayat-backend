import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { Op } from "sequelize";
import userModel from "../model/userModel.js";
import { roleModel } from "../model/roleModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import ResponseService from "../utils/httpService.js";
import { revokedTokenModel } from "../model/revokedTokenModel.js";
import { hashToken, maskUserSensitiveFields } from "../utils/helper.js";
import { normalizeUserMediaFields } from "../utils/base64Upload.js";

export const login = async (req, res) => {
    try {
        const { username, password } = req.body;
        if (typeof username !== "string" || !username.trim() || typeof password !== "string" || !password) {
            return ResponseService.badRequest(res, "Username and password are required");
        }

        const trimmedLogin = username.trim();
        const candidates = await userModel.scope("withPassword").findAll({
            where: {
                is_deleted: false,
                [Op.or]: [
                    { username: { [Op.iLike]: trimmedLogin } },
                    { email: { [Op.iLike]: trimmedLogin } },
                    { villagerCode: { [Op.iLike]: trimmedLogin } },
                ],
            },
            include: [{ model: roleModel, as: "role", attributes: ["id", "name"] }],
        });

        let user = null;
        for (const candidate of candidates) {
            if (await bcrypt.compare(password, candidate.password)) {
                user = candidate;
                break;
            }
        }
        if (!user) return ResponseService.badRequest(res, "Invalid username or password");
        if (user.status === false) {
            return ResponseService.badRequest(res, "Your account is inactive. Please contact the administrator");
        }

        const token = jwt.sign(
            { id: user.id, roleId: user.roleId, role: user.role?.name },
            process.env.JWT_SECRET,
            {
                algorithm: "HS256",
                issuer: "Skylabs",
                audience: "SkylabsGPS",
                subject: String(user.id),
                expiresIn: "1d",
            },
        );

        const { password: _password, aadharHash: _aadharHash, ...safeUser } = user.toJSON();
        if (Array.isArray(safeUser.villageIds) && safeUser.villageIds.length > 0) {
            const villages = await villageMasterModel.findAll({
                where: { id: safeUser.villageIds, is_deleted: false },
                attributes: ["id", "name", "village_code", "gramPanchayatId", "blockId"],
                order: [["name", "ASC"]],
            });
            safeUser.villages = villages;
        }
        return ResponseService.success(res, "Login successfully", {
            user: normalizeUserMediaFields(maskUserSensitiveFields(safeUser)),
            token,
        });
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const logout = async (req, res) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return ResponseService.badRequest(res, 'Token is required');

        const decoded = jwt.decode(token);
        const expiresAt = decoded?.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 24 * 60 * 60 * 1000);

        await revokedTokenModel.findOrCreate({
            where: { token_hash: hashToken(token) },
            defaults: { user_id: req.userId, expires_at: expiresAt },
        });
        await revokedTokenModel.destroy({ where: { expires_at: { [Op.lt]: new Date() } } });
        return ResponseService.success(res, 'Logout successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};