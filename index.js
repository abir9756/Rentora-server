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
const EquipmentsCollection = db.collection('Equipment');


app.get('/', (req, res) => {
  res.send('Hello World!')
})

app.listen(port, () => {
  console.log(`Successfully running on port ${port}`)
})