import express from "express";
import CustomerAuth from "../middleware/customerAuthMiddleware.js";
import {
    addCustomerAddress,
    cancelCustomerOrder,
    checkoutAndInitiateOrder,
    confirmOrderPayment,
    deleteCustomerAddress,
    getCustomerOrder,
    getCustomerProfile,
    getMarketplaceFilters,
    getMarketplaceProduct,
    listCustomerOrders,
    listMarketplaceProducts,
    sendCustomerOtp,
    updateCustomerProfile,
    verifyCustomerOtp,
} from "../controller/ecommerceController.js";

const ecommerceRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: E-Commerce Marketplace
 *   description: Public crop storefront, customer phone OTP auth, delivery address, payment gateway, and order tracking APIs
 */

// Public storefront
ecommerceRouter.get("/filters", getMarketplaceFilters);
ecommerceRouter.get("/products", listMarketplaceProducts);
ecommerceRouter.get("/products/:id", getMarketplaceProduct);

// Customer Phone + OTP Authentication
ecommerceRouter.post("/auth/send-otp", sendCustomerOtp);
ecommerceRouter.post("/auth/verify-otp", verifyCustomerOtp);

// Authenticated Customer profile & delivery addresses
ecommerceRouter.get("/customer/profile", CustomerAuth, getCustomerProfile);
ecommerceRouter.put("/customer/profile", CustomerAuth, updateCustomerProfile);
ecommerceRouter.post("/customer/address", CustomerAuth, addCustomerAddress);
ecommerceRouter.delete("/customer/address/:addressId", CustomerAuth, deleteCustomerAddress);

// Checkout, Payment Gateway & Orders
ecommerceRouter.post("/orders/checkout", CustomerAuth, checkoutAndInitiateOrder);
ecommerceRouter.post("/orders/confirm-payment", CustomerAuth, confirmOrderPayment);
ecommerceRouter.get("/orders", CustomerAuth, listCustomerOrders);
ecommerceRouter.get("/orders/:id", CustomerAuth, getCustomerOrder);
ecommerceRouter.patch("/orders/:id/cancel", CustomerAuth, cancelCustomerOrder);

export default ecommerceRouter;
