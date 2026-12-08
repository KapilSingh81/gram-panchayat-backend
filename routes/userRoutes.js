import express from 'express';
import {
    createAdmin, createSpoc, createStakeholder, createVillager,
    updateAdmin, updateSpoc, updateStakeholder, updateVillager,
    getUserByRole, deleteUserByRole,
    listUsers,
    createAnyUser, updateAnyUser, deleteAnyUser,
    getMyProfile, updateMyProfile,
} from '../controller/userController.js';
import { uploadVillagerFiles, uploadProfileImage } from '../middleware/uploadMiddleware.js';
import Auth from '../middleware/authMiddleware.js';

const userRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: User
 *   description: User master APIs (Admin, SPOC, Stakeholder, Villager)
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     AdminFields:
 *       type: object
 *       properties:
 *         fullName: { type: string, example: Super Admin }
 *         email: { type: string, format: email, example: admin@example.com }
 *         username: { type: string, example: admin }
 *         password: { type: string, minLength: 8, description: Optional on update }
 *         confirmPassword: { type: string }
 *         phoneNumber: { type: string, description: 10 digits, example: "9876543210" }
 *         status: { type: boolean, example: true }
 *     SpocFields:
 *       type: object
 *       properties:
 *         fullName: { type: string, example: Ramesh Patel }
 *         email: { type: string, format: email }
 *         username: { type: string }
 *         password: { type: string, minLength: 8, description: Optional on update }
 *         confirmPassword: { type: string }
 *         phoneNumber: { type: string, example: "9876543210" }
 *         spocType: { type: string, enum: [SINGLE, MULTIPLE] }
 *         stateId: { type: string, format: uuid }
 *         districtId: { type: string, format: uuid }
 *         subDistrictId: { type: string, format: uuid }
 *         blockId: { type: string, format: uuid }
 *         gramPanchayatId: { type: string, format: uuid }
 *         villageIds:
 *           type: array
 *           description: Exactly one id for SINGLE, one or more for MULTIPLE. Must belong to gramPanchayatId (or blockId).
 *           items: { type: string, format: uuid }
 *         status: { type: boolean }
 *     StakeholderFields:
 *       type: object
 *       properties:
 *         fullName: { type: string }
 *         email: { type: string, format: email }
 *         username: { type: string }
 *         password: { type: string, minLength: 8, description: Optional on update }
 *         confirmPassword: { type: string }
 *         phoneNumber: { type: string }
 *         organization: { type: string, example: ABC Foundation }
 *         designation: { type: string, example: Program Manager }
 *         stateId: { type: string, format: uuid, description: Area of interest (optional) }
 *         districtId: { type: string, format: uuid, description: Area of interest (optional) }
 *         status: { type: boolean }
 *     VillagerFields:
 *       type: object
 *       properties:
 *         villagerIdFormat: { type: string, enum: [AUTO, MANUAL], default: AUTO }
 *         villagerCode: { type: string, description: Required only when villagerIdFormat is MANUAL }
 *         firstName: { type: string }
 *         lastName: { type: string }
 *         fatherHusbandName: { type: string }
 *         gender: { type: string, enum: [MALE, FEMALE, OTHER] }
 *         dateOfBirth: { type: string, format: date, description: Age is calculated from this }
 *         age: { type: integer, description: Used only when dateOfBirth is not sent }
 *         religion: { type: string }
 *         category: { type: string }
 *         caste: { type: string }
 *         aadharNumber: { type: string, description: 12 digits }
 *         voterId: { type: string }
 *         phoneNumber: { type: string, description: 10 digits }
 *         email: { type: string, format: email }
 *         address: { type: string }
 *         khasraNumber: { type: string }
 *         photograph: { type: string, format: binary }
 *         stateId: { type: string, format: uuid }
 *         districtId: { type: string, format: uuid }
 *         subDistrictId: { type: string, format: uuid }
 *         blockId: { type: string, format: uuid }
 *         gramPanchayatId: { type: string, format: uuid }
 *         villageId: { type: string, format: uuid }
 *         documentType: { type: string }
 *         documentFile: { type: string, format: binary }
 *         password: { type: string, description: Defaults to the phone number on create }
 *         status: { type: boolean }
 */

/**
 * @swagger
 * /api/user/admin/create:
 *   post:
 *     summary: Create an admin
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/AdminFields'
 *               - type: object
 *                 required: [fullName, email, password, confirmPassword, phoneNumber]
 *     responses:
 *       201: { description: Admin created successfully }
 *       400: { description: Validation error or duplicate email/username }
 *       404: { description: Admin role not found }
 */
userRouter.post('/admin/create', uploadProfileImage, createAdmin);

/**
 * @swagger
 * /api/user/admin/update/{id}:
 *   put:
 *     summary: Update an admin (password optional)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AdminFields'
 *     responses:
 *       200: { description: Admin updated successfully }
 *       400: { description: Validation error, invalid id, or duplicate }
 *       404: { description: Admin not found }
 */
userRouter.put('/admin/update/:id', uploadProfileImage, updateAdmin);

/**
 * @swagger
 * /api/user/spoc/create:
 *   post:
 *     summary: Create a SPOC
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/SpocFields'
 *               - type: object
 *                 required: [fullName, email, username, password, confirmPassword, phoneNumber, spocType, villageIds]
 *     responses:
 *       201: { description: SPOC created successfully }
 *       400: { description: Validation error, duplicate, or invalid villages }
 *       404: { description: Role or location not found }
 */
userRouter.post('/spoc/create', Auth, uploadProfileImage, createSpoc);

/**
 * @swagger
 * /api/user/spoc/update/{id}:
 *   put:
 *     summary: Update a SPOC (password optional)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SpocFields'
 *     responses:
 *       200: { description: SPOC updated successfully }
 *       400: { description: Validation error, invalid id, duplicate, or invalid villages }
 *       404: { description: SPOC or location not found }
 */
userRouter.put('/spoc/update/:id', Auth, uploadProfileImage, updateSpoc);

/**
 * @swagger
 * /api/user/stakeholder/create:
 *   post:
 *     summary: Create a stakeholder
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/StakeholderFields'
 *               - type: object
 *                 required: [fullName, email, username, password, confirmPassword, phoneNumber, organization, designation]
 *     responses:
 *       201: { description: Stakeholder created successfully }
 *       400: { description: Validation error or duplicate email/username }
 *       404: { description: Role or location not found }
 */
userRouter.post('/stakeholder/create', Auth, uploadProfileImage, createStakeholder);

/**
 * @swagger
 * /api/user/stakeholder/update/{id}:
 *   put:
 *     summary: Update a stakeholder (password optional)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/StakeholderFields'
 *     responses:
 *       200: { description: Stakeholder updated successfully }
 *       400: { description: Validation error, invalid id, or duplicate }
 *       404: { description: Stakeholder or location not found }
 */
userRouter.put('/stakeholder/update/:id', Auth, uploadProfileImage, updateStakeholder);

/**
 * @swagger
 * /api/user/villager/create:
 *   post:
 *     summary: Register a villager (multipart, villager ID auto-generated unless MANUAL)
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/VillagerFields'
 *               - type: object
 *                 required: [firstName, lastName, fatherHusbandName, gender, category, aadharNumber, phoneNumber, stateId, districtId, subDistrictId, blockId, villageId]
 *     responses:
 *       201: { description: Villager created successfully }
 *       400: { description: Validation error, duplicate, or invalid file }
 *       404: { description: Role or location not found }
 */
userRouter.post('/villager/create', Auth, uploadVillagerFiles, createVillager);

/**
 * @swagger
 * /api/user/villager/update/{id}:
 *   put:
 *     summary: Update a villager (multipart; send files only to replace them)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/VillagerFields'
 *     responses:
 *       200: { description: Villager updated successfully }
 *       400: { description: Validation error, invalid id, duplicate, or invalid file }
 *       404: { description: Villager or location not found }
 */
userRouter.put('/villager/update/:id', Auth, uploadVillagerFiles, updateVillager);

/**
 * @swagger
 * /api/user/list:
 *   get:
 *     summary: List users (optionally filtered by role, location, status, and search; SPOC login automatically scopes to villagers in SPOC's assigned villages)
 *     tags: [User]
 *     parameters:
 *       - { in: query, name: role, schema: { type: string, enum: [admin, spoc, stakeholder, villager] }, description: Optional. Omit to get all users (SPOC always receives villagers). }
 *       - { in: query, name: stateId, schema: { type: string, format: uuid } }
 *       - { in: query, name: districtId, schema: { type: string, format: uuid } }
 *       - { in: query, name: subDistrictId, schema: { type: string, format: uuid } }
 *       - { in: query, name: blockId, schema: { type: string, format: uuid } }
 *       - { in: query, name: gramPanchayatId, schema: { type: string, format: uuid } }
 *       - { in: query, name: villageId, schema: { type: string, format: uuid }, description: "SPOCs assigned to this village and villagers living in it." }
 *       - { in: query, name: spocType, schema: { type: string, enum: [SINGLE, MULTIPLE] }, description: Returns only SPOCs of that type. }
 *       - { in: query, name: status, schema: { type: boolean }, description: Filter by active/inactive status }
 *       - { in: query, name: search, schema: { type: string }, description: Search by fullName, firstName, lastName, villagerCode, or voterId }
 *     responses:
 *       200: { description: List of users, each with its role }
 *       400: { description: Invalid role or filter }
 */
userRouter.get('/profile', Auth, getMyProfile);
userRouter.put('/profile', Auth, uploadProfileImage, updateMyProfile);
userRouter.post('/create', Auth, uploadProfileImage, createAnyUser);
userRouter.put('/update/:id', Auth, uploadProfileImage, updateAnyUser);
userRouter.delete('/delete/:id', Auth, deleteAnyUser);

userRouter.get('/list', Auth, listUsers);

/**
 * @swagger
 * /api/user/{role}/get/{id}:
 *   get:
 *     summary: Get one user of a role
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: role, required: true, schema: { type: string, enum: [admin, spoc, stakeholder, villager] } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: User details }
 *       400: { description: Invalid role or id }
 *       404: { description: User not found }
 */
userRouter.get('/:role/get/:id', Auth, getUserByRole);

/**
 * @swagger
 * /api/user/{role}/delete/{id}:
 *   delete:
 *     summary: Delete a user of a role (soft delete)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: role, required: true, schema: { type: string, enum: [admin, spoc, stakeholder, villager] } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: User deleted successfully }
 *       400: { description: Invalid role or id }
 *       404: { description: User not found }
 */
userRouter.delete('/:role/delete/:id', Auth, deleteUserByRole);

export default userRouter;