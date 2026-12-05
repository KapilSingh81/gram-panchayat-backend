import jwt from "jsonwebtoken";
import ResponseService from "../utils/httpService.js";
import { revokedTokenModel } from "../model/revokedTokenModel.js";
import { hashToken } from "../utils/helper.js";

const Auth = async (req, res, next) => {
    try {
        const header = req.headers["authorization"];
        if (!header) {
            return ResponseService.unauthorized(res, "Unauthorized - Please login again");
        }
        const token = header.startsWith("Bearer ") ? header.slice(7) : header;

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (err) {
            return ResponseService.unauthorized(
                res,
                err.name === "TokenExpiredError"
                    ? "Session expired - Please login again"
                    : "Unauthorized - Invalid token"
            );
        }        

        if (!decoded.id) {
            return ResponseService.unauthorized(res, "Unauthorized - Invalid token");
        }
        if (!decoded.roleId) {
            return ResponseService.unauthorized(res, "Role not assigned, contact admin");
        }
        const revoked = await revokedTokenModel.findOne({
            where: { token_hash: hashToken(token) },
            attributes: ['id'],
            raw: true,
        });
        if (revoked) {
            return ResponseService.unauthorized(res, "Session expired - Please login again");
        }

        req.userId = decoded.id;
        req.roleId = decoded.roleId;
        req.userRole = decoded.role || null;
        next();
    } catch (error) {
        console.log(error);
        return ResponseService.error(res, error.message);
    }
};

export default Auth;