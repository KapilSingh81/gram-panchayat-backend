import express from "express";
import Auth from "../middleware/authMiddleware.js";
import {
    createServiceIssue,
    listServiceIssues,
    getServiceIssueById,
    updateServiceIssue,
    updateServiceIssueStatus,
    deleteServiceIssue,
} from "../controller/serviceIssueController.js";

const serviceIssueRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Service Issue
 *   description: SPOC village-wise villager service issue management APIs
 */

/**
 * @swagger
 * /api/service-issue/create:
 *   post:
 *     summary: Issue a service/category request for a villager in SPOC's assigned village
 *     tags: [Service Issue]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [villageId, villagerId, categoryId, remarks]
 *             properties:
 *               villageId:
 *                 type: string
 *                 format: uuid
 *                 description: Optional only if SPOC is assigned to a single village
 *               villagerId:
 *                 type: string
 *                 format: uuid
 *               categoryId:
 *                 type: string
 *                 format: uuid
 *                 description: Service / Category ID
 *               remarks:
 *                 type: string
 *                 example: Handpump repair requested near ward 3
 *               spocId:
 *                 type: string
 *                 format: uuid
 *                 description: Admin only - assign issue on behalf of a specific SPOC
 *     responses:
 *       201: { description: Service issued successfully }
 *       400: { description: Validation error or villager does not belong to selected village }
 *       403: { description: Unauthorized role or village outside SPOC scope }
 *       404: { description: Village, villager, or service category not found }
 */
serviceIssueRouter.post("/create", Auth, createServiceIssue);

/**
 * @swagger
 * /api/service-issue/list:
 *   get:
 *     summary: List issued services (automatically scoped to SPOC's assigned villages)
 *     tags: [Service Issue]
 *     parameters:
 *       - { in: query, name: villageId, schema: { type: string, format: uuid } }
 *       - { in: query, name: spocId, schema: { type: string, format: uuid }, description: Admin only - filter by SPOC }
 *       - { in: query, name: villagerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid }, description: "Service/category id" }
 *       - { in: query, name: status, schema: { type: string, enum: [PENDING, COMPLETED, CANCELLED, OPEN, CLOSED, CANCEL] } }
 *       - { in: query, name: fromDate, schema: { type: string, format: date }, description: YYYY-MM-DD }
 *       - { in: query, name: toDate, schema: { type: string, format: date }, description: YYYY-MM-DD }
 *       - { in: query, name: search, schema: { type: string }, description: Search by issueNumber, remarks, villager name/code, category, or village }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 }, description: Optional pagination page }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1 }, description: Optional pagination limit }
 *     responses:
 *       200: { description: List of service issues }
 *       400: { description: Invalid filter }
 *       403: { description: Village outside SPOC scope }
 */
serviceIssueRouter.get("/list", Auth, listServiceIssues);

/**
 * @swagger
 * /api/service-issue/get/{id}:
 *   get:
 *     summary: Get a single service issue by ID
 *     tags: [Service Issue]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Service issue details }
 *       403: { description: Outside SPOC scope }
 *       404: { description: Service issue not found }
 */
serviceIssueRouter.get("/get/:id", Auth, getServiceIssueById);

/**
 * @swagger
 * /api/service-issue/update/{id}:
 *   put:
 *     summary: Update a service issue (category, remarks, status, statusRemarks)
 *     tags: [Service Issue]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               categoryId: { type: string, format: uuid }
 *               remarks: { type: string }
 *               status: { type: string, enum: [PENDING, COMPLETED, CANCELLED] }
 *               statusRemarks: { type: string }
 *     responses:
 *       200: { description: Service issue updated successfully }
 *       400: { description: Validation error }
 *       403: { description: Outside SPOC scope }
 *       404: { description: Service issue or category not found }
 */
serviceIssueRouter.put("/update/:id", Auth, updateServiceIssue);

/**
 * @swagger
 * /api/service-issue/status/{id}:
 *   patch:
 *     summary: Update status of a service issue (PENDING/OPEN, COMPLETED/CLOSED, CANCELLED/CANCEL)
 *     tags: [Service Issue]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [PENDING, COMPLETED, CANCELLED]
 *               statusRemarks:
 *                 type: string
 *                 example: Issue resolved by panchayat technician
 *     responses:
 *       200: { description: Service issue status updated successfully }
 *       400: { description: Invalid status }
 *       403: { description: Outside SPOC scope }
 *       404: { description: Service issue not found }
 *   put:
 *     summary: Update status of a service issue (PUT alias for PATCH)
 *     tags: [Service Issue]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [PENDING, COMPLETED, CANCELLED]
 *               statusRemarks:
 *                 type: string
 *                 example: Issue resolved by panchayat technician
 *     responses:
 *       200: { description: Service issue status updated successfully }
 *       400: { description: Invalid status }
 *       403: { description: Outside SPOC scope }
 *       404: { description: Service issue not found }
 */
serviceIssueRouter.patch("/status/:id", Auth, updateServiceIssueStatus);
serviceIssueRouter.put("/status/:id", Auth, updateServiceIssueStatus);

/**
 * @swagger
 * /api/service-issue/delete/{id}:
 *   delete:
 *     summary: Soft delete a service issue
 *     tags: [Service Issue]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Service issue deleted successfully }
 *       403: { description: Outside SPOC scope }
 *       404: { description: Service issue not found }
 */
serviceIssueRouter.delete("/delete/:id", Auth, deleteServiceIssue);

export default serviceIssueRouter;
