import express from 'express'
import 'dotenv/config'
import cors from 'cors'
import { MongoClient, ObjectId } from 'mongodb';

const app = express()
const port = process.env.PORT || 8000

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
const EquipmentsCollection = db.collection('equipment');


app.get('/', (req, res) => {
  res.send('Hello World!')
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

app.post('/allEquipment', async (req, res) => {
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



app.listen(port, () => {
  console.log(`Successfully running on port ${port}`)
})