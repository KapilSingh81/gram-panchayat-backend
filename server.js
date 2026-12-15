import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import { dbConnect } from './config/db.config.js';
import { ensureBase64StorageSchema } from './utils/base64Upload.js';
import countryRouter from './routes/countryRoutes.js';
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger.config.js";
import stateRouter from './routes/stateRoutes.js';
import districtRouter from './routes/districtRoutes.js';
import subDistrictRouter from './routes/subDistrictRoutes.js';
import blockRouter from './routes/blockRoute.js';
import gramPanchayatRouter from './routes/gramPanchayatRoute.js';
import villageRouter from './routes/villageRoute.js';
import roleRouter from './routes/roleRoute.js';
import userRouter from './routes/userRoutes.js';
import authRouter from './routes/authRoutes.js';
import commonRouter from './routes/commonRoutes.js';
import dashboardRouter from './routes/dashboardRoutes.js';
import categoryRouter from './routes/categoryRoutes.js';
import spocPortalRouter from './routes/spocPortalRoutes.js';
import serviceIssueRouter from './routes/serviceIssueRoutes.js';
import villagerPortalRouter from './routes/villagerPortalRoutes.js';
import ecommerceRouter from './routes/ecommerceRoutes.js';


const app = express();
const port =  process.env.PORT;
app.use(cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use('/uploads', express.static('uploads'));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use('/api/country' , countryRouter);
app.use('/api/state', stateRouter);
app.use('/api/district', districtRouter);
app.use('/api/sub-district', subDistrictRouter);
app.use('/api/block', blockRouter);
app.use('/api/gram-panchayat', gramPanchayatRouter);
app.use('/api/village', villageRouter);
app.use('/api/role', roleRouter);
app.use('/api/user', userRouter);
app.use('/api/auth', authRouter);
app.use('/api/common', commonRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/category', categoryRouter);
app.use('/api/spoc', spocPortalRouter);
app.use('/api/service-issue', serviceIssueRouter);
app.use('/api/villager-portal', villagerPortalRouter);
app.use('/api/ecommerce', ecommerceRouter);

dbConnect.sync()
    .then(() => ensureBase64StorageSchema(dbConnect))
    .then(() => dbConnect.query(`ALTER TABLE service_issues ALTER COLUMN "spocId" DROP NOT NULL;`).catch(() => {}))
    .then(() => console.log('Database synced'))
    .catch(err => console.log(err));

app.get('/', (req, res) => {
    res.send('Welcome to Gram Panchayat API');
});

app.listen(port, "0.0.0.0", () => {
  console.log(`http://localhost:${port}/ `);
});