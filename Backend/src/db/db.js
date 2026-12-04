import mongoose from "mongoose";


// Startup pe MongoDB connection establish kar rahe hain
const connectDb = async ()=> {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        
        console.log("Connected to MongoDB");

    } catch (err) {
        console.error("Error connecting to MongoDB:", err)
    }
}

export default connectDb;