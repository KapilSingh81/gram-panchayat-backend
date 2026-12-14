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

/**
 * @swagger
 * components:
 *   schemas:
 *     ShippingAddressInput:
 *       type: object
 *       required: [fullName, phone, addressLine1, villageOrCity, district, state, pincode]
 *       properties:
 *         label: { type: string, example: Home }
 *         fullName: { type: string, example: Amit Sharma }
 *         phone: { type: string, description: 10-digit Indian mobile number, example: "9876543210" }
 *         addressLine1: { type: string, example: "12 MG Road" }
 *         addressLine2: { type: string, example: Near Panchayat Bhawan }
 *         landmark: { type: string, example: Opposite Primary School }
 *         villageOrCity: { type: string, example: Bopal }
 *         district: { type: string, example: Ahmedabad }
 *         state: { type: string, example: Gujarat }
 *         pincode: { type: string, description: 6-digit pincode, example: "380058" }
 *         isDefault: { type: boolean, example: true }
 */

// Public storefront
/**
 * @swagger
 * /api/ecommerce/filters:
 *   get:
 *     summary: Get available crop categories, units, villages, and districts for storefront filters
 *     tags: [E-Commerce Marketplace]
 *     security: []
 *     responses:
 *       200: { description: Marketplace filters fetched }
 */
ecommerceRouter.get("/filters", getMarketplaceFilters);

/**
 * @swagger
 * /api/ecommerce/products:
 *   get:
 *     summary: List active marketplace crop products with filtering, sorting, and pagination
 *     tags: [E-Commerce Marketplace]
 *     security: []
 *     parameters:
 *       - { in: query, name: inStockOnly, schema: { type: boolean, default: true }, description: Set to false to include out-of-stock active listings }
 *       - { in: query, name: cropCategory, schema: { type: string, enum: [GRAINS, VEGETABLES, FRUITS, PULSES, SPICES, OILSEEDS, DAIRY, ORGANIC_FERTILIZER, OTHER] } }
 *       - { in: query, name: isOrganic, schema: { type: boolean }, description: Set to true to filter organic crops only }
 *       - { in: query, name: villageId, schema: { type: string, format: uuid } }
 *       - { in: query, name: districtId, schema: { type: string, format: uuid } }
 *       - { in: query, name: search, schema: { type: string }, description: Search by cropName, variety, or description }
 *       - { in: query, name: sort, schema: { type: string, enum: [price_asc, price_desc] }, description: Sort order (defaults to newest first) }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 200, default: 24 } }
 *     responses:
 *       200: { description: Marketplace products fetched successfully }
 *       400: { description: Invalid cropCategory, villageId, or districtId }
 */
ecommerceRouter.get("/products", listMarketplaceProducts);

/**
 * @swagger
 * /api/ecommerce/products/{id}:
 *   get:
 *     summary: Get public details of a single active crop product
 *     tags: [E-Commerce Marketplace]
 *     security: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Crop product fetched successfully }
 *       400: { description: Invalid product ID }
 *       404: { description: Crop product not found }
 */
ecommerceRouter.get("/products/:id", getMarketplaceProduct);

// Customer Phone + OTP Authentication
/**
 * @swagger
 * /api/ecommerce/auth/send-otp:
 *   post:
 *     summary: Send a 6-digit login OTP to a customer's 10-digit mobile number
 *     tags: [E-Commerce Marketplace]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [phoneNumber]
 *             properties:
 *               phoneNumber: { type: string, description: 10-digit mobile number starting with 6-9, example: "9876543210" }
 *     responses:
 *       200: { description: OTP sent to your mobile number }
 *       400: { description: Invalid 10-digit mobile number }
 */
ecommerceRouter.post("/auth/send-otp", sendCustomerOtp);

/**
 * @swagger
 * /api/ecommerce/auth/verify-otp:
 *   post:
 *     summary: Verify customer OTP and issue a customer JWT (valid for 7 days)
 *     tags: [E-Commerce Marketplace]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [phoneNumber, otp]
 *             properties:
 *               phoneNumber: { type: string, example: "9876543210" }
 *               otp: { type: string, description: 6-digit OTP, example: "123456" }
 *               fullName: { type: string, description: Optional name used when creating a new customer account, example: Amit Sharma }
 *     responses:
 *       200: { description: OTP verified successfully (returns customer profile and JWT token) }
 *       400: { description: Invalid phone/OTP, expired OTP, or too many failed attempts }
 */
ecommerceRouter.post("/auth/verify-otp", verifyCustomerOtp);

// Authenticated Customer profile & delivery addresses
/**
 * @swagger
 * /api/ecommerce/customer/profile:
 *   get:
 *     summary: Get the logged-in customer's profile and saved delivery addresses
 *     tags: [E-Commerce Marketplace]
 *     responses:
 *       200: { description: Customer profile fetched }
 *       401: { description: Unauthorized - invalid or expired customer token }
 */
ecommerceRouter.get("/customer/profile", CustomerAuth, getCustomerProfile);

/**
 * @swagger
 * /api/ecommerce/customer/profile:
 *   put:
 *     summary: Update the logged-in customer's name or email
 *     tags: [E-Commerce Marketplace]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               fullName: { type: string, nullable: true, example: Amit Sharma }
 *               email: { type: string, format: email, nullable: true, example: amit@example.com }
 *     responses:
 *       200: { description: Profile updated }
 *       401: { description: Unauthorized }
 */
ecommerceRouter.put("/customer/profile", CustomerAuth, updateCustomerProfile);

/**
 * @swagger
 * /api/ecommerce/customer/address:
 *   post:
 *     summary: Add a saved delivery address for the logged-in customer
 *     tags: [E-Commerce Marketplace]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ShippingAddressInput'
 *     responses:
 *       201: { description: Delivery address saved }
 *       400: { description: Address validation error }
 *       401: { description: Unauthorized }
 */
ecommerceRouter.post("/customer/address", CustomerAuth, addCustomerAddress);

/**
 * @swagger
 * /api/ecommerce/customer/address/{addressId}:
 *   delete:
 *     summary: Remove a saved delivery address by ID
 *     tags: [E-Commerce Marketplace]
 *     parameters:
 *       - { in: path, name: addressId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Address removed }
 *       401: { description: Unauthorized }
 */
ecommerceRouter.delete("/customer/address/:addressId", CustomerAuth, deleteCustomerAddress);

// Checkout, Payment Gateway & Orders
/**
 * @swagger
 * /api/ecommerce/orders/checkout:
 *   post:
 *     summary: Initiate checkout and create per-farmer crop orders (COD places immediately; online methods await payment confirmation)
 *     tags: [E-Commerce Marketplace]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               items:
 *                 type: array
 *                 minItems: 1
 *                 items:
 *                   type: object
 *                   required: [productId, tierId, quantity]
 *                   properties:
 *                     productId: { type: string, format: uuid }
 *                     tierId: { type: string, description: Price tier ID from the product's priceTiers }
 *                     quantity: { type: integer, minimum: 1, example: 2 }
 *               paymentMethod:
 *                 type: string
 *                 enum: [UPI, CARD, NET_BANKING, COD]
 *                 default: UPI
 *               addressId:
 *                 type: string
 *                 format: uuid
 *                 description: Saved customer address ID (used if shippingAddress is omitted)
 *               shippingAddress:
 *                 $ref: '#/components/schemas/ShippingAddressInput'
 *     responses:
 *       201: { description: Checkout initiated or COD order placed successfully }
 *       400: { description: Empty cart, invalid address/product/tier, or insufficient stock }
 *       401: { description: Unauthorized }
 */
ecommerceRouter.post("/orders/checkout", CustomerAuth, checkoutAndInitiateOrder);

/**
 * @swagger
 * /api/ecommerce/orders/confirm-payment:
 *   post:
 *     summary: Confirm or fail payment for a checkoutGroupId and deduct stock on success
 *     tags: [E-Commerce Marketplace]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [checkoutGroupId]
 *             properties:
 *               checkoutGroupId: { type: string, example: CHK-1734000000000-A1B2 }
 *               action: { type: string, enum: [SUCCESS, FAILED], default: SUCCESS }
 *     responses:
 *       200: { description: Payment successful and order placed with farmer }
 *       400: { description: Missing checkoutGroupId, payment failed, or insufficient stock }
 *       401: { description: Unauthorized }
 *       404: { description: Checkout session not found }
 */
ecommerceRouter.post("/orders/confirm-payment", CustomerAuth, confirmOrderPayment);

/**
 * @swagger
 * /api/ecommerce/orders:
 *   get:
 *     summary: List orders placed by the logged-in customer
 *     tags: [E-Commerce Marketplace]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 200, default: 20 } }
 *     responses:
 *       200: { description: Customer orders fetched successfully }
 *       401: { description: Unauthorized }
 */
ecommerceRouter.get("/orders", CustomerAuth, listCustomerOrders);

/**
 * @swagger
 * /api/ecommerce/orders/{id}:
 *   get:
 *     summary: Get a single customer order by ID
 *     tags: [E-Commerce Marketplace]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Order fetched successfully }
 *       400: { description: Invalid order ID }
 *       401: { description: Unauthorized }
 *       404: { description: Order not found }
 */
ecommerceRouter.get("/orders/:id", CustomerAuth, getCustomerOrder);

/**
 * @swagger
 * /api/ecommerce/orders/{id}/cancel:
 *   patch:
 *     summary: Cancel a customer order (allowed before farmer confirmation; restores deducted stock)
 *     tags: [E-Commerce Marketplace]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               reason: { type: string, example: Ordered by mistake }
 *     responses:
 *       200: { description: Order cancelled successfully }
 *       400: { description: Invalid order ID or order cannot be cancelled after farmer confirmation }
 *       401: { description: Unauthorized }
 *       404: { description: Order not found }
 */
ecommerceRouter.patch("/orders/:id/cancel", CustomerAuth, cancelCustomerOrder);

export default ecommerceRouter;
