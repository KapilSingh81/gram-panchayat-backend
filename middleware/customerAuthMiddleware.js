import jwt from "jsonwebtoken";
import ResponseService from "../utils/httpService.js";
import customerModel from "../model/customerModel.js";

const CustomerAuth = async (req, res, next) => {
    try {
        const header = req.headers["authorization"];
        if (!header) {
            return ResponseService.unauthorized(res, "Please login with your phone number to continue");
        }
        const token = header.startsWith("Bearer ") ? header.slice(7) : header;

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (err) {
            return ResponseService.unauthorized(
                res,
                err.name === "TokenExpiredError"
                    ? "Session expired - Please login with OTP again"
                    : "Unauthorized - Invalid customer token"
            );
        }

        if (!decoded?.id || decoded?.type !== "CUSTOMER") {
            return ResponseService.unauthorized(res, "Unauthorized - Invalid customer session");
        }

        const customer = await customerModel.findOne({
            where: { id: decoded.id, is_deleted: false },
        });
        if (!customer) {
            return ResponseService.unauthorized(res, "Customer account not found");
        }
        if (customer.status === false) {
            return ResponseService.forbidden(res, "Customer account is inactive");
        }

        req.customerId = customer.id;
        req.customer = customer;
        next();
    } catch (error) {
        console.error(error);
        return ResponseService.error(res, error.message);
    }
};

export default CustomerAuth;
