import { Pinecone } from '@pinecone-database/pinecone'

const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const ChatGptindex = pc.Index("chat-gpt-new");

// Upserts a message embedding with chat/user metadata for cross-chat semantic recall
const createMemory = async ({ vectors, metadata, messageId }) => {

    await ChatGptindex.upsert([ {
        id: messageId,
        values: vectors,
        metadata,
    }])
}


// Queries top-k similar past messages, optionally filtered by user/chat metadata
const queryMemory = async ({ queryVector, limit = 5, metadata }) => {
    const data = await ChatGptindex.query({
        vector: queryVector,
        topK: limit,
        filter: metadata ? metadata : undefined,
        includeMetadata: true
    })

    return data.matches
}

export { createMemory, queryMemory}