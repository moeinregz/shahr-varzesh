import { MongoClient, ObjectId } from 'mongodb';

let connection;

async function client() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI تنظیم نشده است');
  connection ??= new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 10,
  }).connect().catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export async function db() {
  return (await client()).db(process.env.MONGODB_DB || 'shahrvarzesh');
}

export async function transaction(operation) {
  return (await client()).withSession((session) => session.withTransaction(() => operation(session)));
}

export { ObjectId };
