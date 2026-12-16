import express from 'express'
import 'dotenv/config'
import cors from 'cors'
import { MongoClient, ObjectId } from 'mongodb';
import Stripe from 'stripe';


const app = express()
const port = process.env.PORT || 8000
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)

//middleware
app.use(express.json())
app.use(cors())

const client = new MongoClient(`mongodb://${process.env.DB_USER}:${process.env.DB_PASSWORD}@ac-pyi5llq-shard-00-00.hm9rksz.mongodb.net:27017,ac-pyi5llq-shard-00-01.hm9rksz.mongodb.net:27017,ac-pyi5llq-shard-00-02.hm9rksz.mongodb.net:27017/?ssl=true&replicaSet=atlas-12nzkq-shard-0&authSource=admin`);


export  async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}
const mongoClient = await connectToMongoDB()
const db = mongoClient.db('rentora');
const usersCollection = db.collection('user');
const sessionCollection = db.collection('session');
const EquipmentsCollection = db.collection('equipment');
const applicationsCollection = db.collection('applications');
const paymentsCollection = db.collection('payments');


const verifyToken = async (req, res, next) => {
    const authHeader = req.headers.authorization;
     console.log(authHeader)
    if (!authHeader) {
        res.status(401).send({ message: 'Unauthorized' });
        return;
    }
    const token = authHeader.split(' ')[1];
   
    if (!token) {
        res.status(401).send({ message: 'Unauthorized' });
        return;
    }

    const query = { token };
    const session = await sessionCollection.findOne(query);
    if (!session) {
        res.status(401).send({ message: 'Unauthorized' });
        return;
    }

    const userId = session.userId;

    const userQuery = { _id: new ObjectId(userId) };
    const user = await usersCollection.findOne(userQuery);
    if (!user) {
        res.status(401).send({ message: 'Unauthorized' });
        return;
    }

    req.user = user;
    next();
}


const verifyCustomer = async (req, res, next) => {
    if (req.user.role !== 'customer') {
        res.status(403).send({ message: 'Forbidden' });
        return;
    }
    next();
}

const verifyOwner = async (req, res, next) => {
    if ( req.user.role !== 'owner') {
        res.status(403).send({ message: 'Forbidden' });
        return;
    }
    next();
}

const verifyAdmin = async (req, res, next) => {
    if (req.user.role !== 'admin') {
        res.status(403).send({ message: 'Forbidden' });
        return;
    }
    next();
}

// const verifyCustomerOrOwner = async(req, res, next) => {
//   if (req.user.role !== "customer" || req.user.role !== "owner") {
//     res.status(403).send({ message: "Forbidden" });
//     return ;
//   }
//   next();

// };




function toObjectId(value) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

// Marks the paid rental as confirmed. When the payment was started from an
// existing application its id is used; otherwise a new application is created
// from the equipment and the rental details passed through Stripe metadata.
async function confirmRental(session, userId) {
  const metadata = session.metadata || {};
  const paymentIntent =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id;
  const paidAt = new Date();
  const paymentFields = {
    paymentStatus: "confirmed",
    paymentIntent: paymentIntent ?? null,
    paymentSessionId: session.id,
    paidAt,
  };

  const applicationId = toObjectId(metadata.applicationId);

  if (applicationId) {
    const result = await applicationsCollection.updateOne(
      { _id: applicationId, userId },
      { $set: paymentFields }
    );

    if (result.matchedCount > 0) {
      return { confirmed: true, applicationId: metadata.applicationId };
    }
  }

  const equipmentId = toObjectId(metadata.equipmentId);

  if (!equipmentId) {
    return null;
  }

  const recorded = await applicationsCollection.findOne({
    userId,
    paymentSessionId: session.id,
  });

  if (recorded) {
    await applicationsCollection.updateOne(
      { _id: recorded._id },
      { $set: paymentFields }
    );

    return { confirmed: true, applicationId: recorded._id.toString() };
  }

  const equipment = await EquipmentsCollection.findOne({ _id: equipmentId });
  const amount = Number(metadata.amount);
  const days = Number(metadata.days);
  const quantity = Number(metadata.quantity);

  const application = {
    equipmentId: equipmentId.toString(),
    userId,
    email: session.customer_details?.email || session.customer_email || "",
    applicantName: session.customer_details?.name || "",
    equipmentImage: equipment?.equipmentImage ?? "",
    equipmentName:
      equipment?.equipmentName || metadata.equipment || "Equipment",
    category: equipment?.category ?? "",
    location: equipment?.location ?? "",
    startDate: metadata.startDate || "",
    endDate: metadata.endDate || "",
    days: Number.isFinite(days) && days > 0 ? days : null,
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
    rentalPrice:
      Number.isFinite(amount) && amount > 0
        ? amount
        : Number(session.amount_total || 0) / 100,
    rentalType: equipment?.rentalType ?? null,
    availableQuantity: equipment?.availableQuantity ?? "",
    bookingStatus: "Confirmed",
    appliedAt: paidAt.toISOString(),
    ...paymentFields,
  };

  const result = await applicationsCollection.insertOne(application);

  return { confirmed: true, applicationId: result.insertedId.toString() };
}

app.get('/', (req, res) => {
  res.send('Hello World!')
})


//user related api
app.get ('/users',verifyToken,verifyAdmin,async (req,res) =>{
  const cursor = usersCollection.find({})
  const result = await cursor.toArray()
  res.send(result)
})

app.get('/users/:id/premium', async(req, res) =>{
    const id = req.params.id;
    const query = { _id: new ObjectId(id) };
    const result = await usersCollection.findOne(query, { projection: { isPremium: 1 } });
    res.send(result);
})

app.patch('/users/:id/role',verifyToken,verifyAdmin, async(req,res)=>{
  const id = req.params.id;
  const query = {_id: new ObjectId(id) };
  const updatedDoc ={
    $set:{
      role:req.body.role
    }
  }
  const result = await usersCollection.updateOne(query,updatedDoc)
  res.send(result)
})


//Equipment related api
app.get('/allEquipment', async (req, res) => {
  const query = {}
  console.log(req.query)
  if(req.query){
    if(req.query.condition){
      query.jobType = req.query.jobType
    }
    if(req.query.category){
      query.category = req.query.category 
    }
    
     if (req.query.status) {
    query.status = req.query.status
  }

      if (req.query.search) {
            query.$or = [
                { location: { $regex: req.query.search, $options: 'i' } },
                { brand: { $regex: req.query.search, $options: 'i' } },
                { equipmentName: { $regex: req.query.search, $options: 'i' } },
                { rentalTerms: { $regex: req.query.search, $options: 'i' } }
            ];
        }
  }
  const cursor = EquipmentsCollection.find(query)
  const result = await cursor.toArray()
  res.send(result)
})

app.get('/allEquipment/:id', async (req, res) => {
  const id = req.params.id;
  const query = { _id: new ObjectId(id) };
  const result = await EquipmentsCollection.findOne(query);
  res.send(result);
})

app.get('/allEquipment/owner/:email',async(req,res)=>{
  const {email}=req.params
  const result = await EquipmentsCollection.find({ownerEmail:email}).toArray()
  res.send(result)
})

app.post('/allEquipment',verifyToken,verifyOwner,async (req, res) => {
  const job = req.body;
  const result = await EquipmentsCollection.insertOne(job);
  res.send(result);
})

app.patch('/allEquipment/:id', async (req, res) => {
  const id = req.params.id;
  const updatedEquipment = req.body;
  const result = await EquipmentsCollection.updateOne({ _id: new ObjectId(id) }, { $set: updatedEquipment });
  res.send(result);
})

app.delete('/allEquipment/:id', async (req, res) => {
  const id = req.params.id;
  const result = await EquipmentsCollection.deleteOne({ _id: new ObjectId(id) });
  res.send(result);
})

//application related route

app.get('/applications',verifyToken,async (req, res) => {
  const query = {}

  if (req.query.userId) {
    query.userId = req.query.userId
  }

  if (req.query.email) {
    query.email = req.query.email
  }

  if (req.query.equipmentId) {
      const equipmentQuery = { _id: new ObjectId(req.query.equipmentId) };
        const equipment = await EquipmentsCollection.findOne(equipmentQuery);
        console.log(equipment)
        if (equipment.ownerId !== req.user._id.toString() && req.user.role !=='admin' ) {
            res.status(403).send({ message: 'Forbidden' });
            return;
        }
    query.equipmentId = req.query.equipmentId
  }


  if (req.query.status) {
    query.status = req.query.status
  }

  if (req.query.archived !== undefined) {
    query.archived = req.query.archived === 'true'
  }

  const cursor = applicationsCollection.find(query).sort({ appliedAt: -1 })
  const result = await cursor.toArray()
  res.send(result)
})

app.get('/applications/count', async (req, res) => {
  const query = {}
  const result = await applicationsCollection.countDocuments(query)
  res.send({ count: result })
})

app.post('/applications',verifyToken,verifyOwner, async (req, res) => {
  const application = req.body;
  const result = await applicationsCollection.insertOne(application);
  res.send(result);
})

app.patch('/applications/:id', async (req, res) => {
  const id = req.params.id;
  const updatedApplication = req.body.status;
  const result = await applicationsCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: updatedApplication }
  );
  res.send(result);
})


//payment related api
app.get('/payments', async (req, res) => {
  const query = {}

  if (req.query.userId) {
    query.userId = req.query.userId
  }

  if (req.query.email) {
    query.customer_email = req.query.email
  }

  const result = await paymentsCollection
    .find(query)
    .sort({ payment_date: -1 })
    .toArray()

  res.send(result)
})

app.post('/payments/checkout-verify', async (req, res) => {
  try {
    const { sessionId } = req.body;

    if (!sessionId) {
      return res.status(400).send({
        success: false,
        message: "Session ID is required",
      });
    }

    console.log("1. Received session ID:", sessionId);

    // Retrieve Stripe checkout session
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    console.log("2. Stripe session:", {
      status: session.status,
      payment_status: session.payment_status,
      customer_email: session.customer_details?.email,
      metadata: session.metadata,
    });

    if (
      session.status !== "complete" ||
      session.payment_status !== "paid"
    ) {
      return res.status(400).send({
        success: false,
        message: "Payment not completed",
      });
    }

    const userId = session.metadata?.userId;

    if (!userId) {
      return res.status(400).send({
        success: false,
        message: "User ID missing from Stripe metadata",
      });
    }

    // Confirm the rental even on retries so a previously failed application
    // update can recover when the success page is reloaded.
    let rental = null;

    try {
      rental = await confirmRental(session, userId);
    } catch (rentalError) {
      console.error("Could not confirm rental:", rentalError);
    }

    const existingPayment = await paymentsCollection.findOne({
      sessionId,
    });

    if (existingPayment) {
      return res.status(200).send({
        success: true,
        message: "Payment already verified",
        payment: existingPayment,
        rental,
      });
    }

    const payment = {
      sessionId,
      status: session.status,
      payment_status: session.payment_status,
      customer_email:
        session.customer_details?.email || session.customer_email,
      payment_date: new Date(),
      userId,
      payment_intent: session.payment_intent,
      amount_total: session.amount_total,
      currency: session.currency,
    };

    console.log("3. Inserting payment:", payment);

    const result = await paymentsCollection.insertOne(payment);

    console.log("4. Payment inserted:", result.insertedId);

    // Update premium status only if user ID is a valid MongoDB ObjectId
    if (!ObjectId.isValid(userId)) {
      console.error("Invalid MongoDB user ID:", userId);

      return res.status(200).send({
        success: true,
        message: "Payment saved, but user ID could not update premium status",
        paymentId: result.insertedId,
        rental,
      });
    }

    const updateResult = await usersCollection.updateOne(
      { _id: new ObjectId(userId) },
      {
        $set: {
          isPremium: true,
        },
      }
    );

    console.log("5. User updated:", updateResult.modifiedCount);

    res.status(200).send({
      success: true,
      paymentId: result.insertedId,
      rental,
      updateResult,
    });

  } catch (error) {
    console.error("Payment verification error:", error);

    res.status(500).send({
      success: false,
      message: error.message || "Payment verification failed",
    });
  }
});


app.listen(port, () => {
  console.log(`Successfully running on port ${port}`)
})