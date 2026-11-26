import mongoose from "mongoose";

const messageSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user'
    },
    chat: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "chat"
    },
    content: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: [ "user", "model", "system"],
        default: "user"
    },
    // [STUDY NOTE]: Attachment metadata fields — stores only file name and MIME type in MongoDB instead of raw base64
    // payloads, keeping message documents lightweight while still rendering attachment badges in chat history.
    attachmentName: {
        type: String,
        default: null
    },
    attachmentType: {
        type: String,
        default: null
    }
}, {
    timestamps: true
})

const messageModel = mongoose.model("message", messageSchema);


export default messageModel;