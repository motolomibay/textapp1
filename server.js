const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const http = require('http');
const { HfInference } = require('@huggingface/inference');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['*']
  }
});

app.use(cors());
app.use(express.json());

// MongoDB connection


mongoose.connect('mongodb+srv://motolomifeleke:gtRU45qwEfwTxIHJ@cluster0.3eqbcqm.mongodb.net/');

// User schema
const userSchema = new mongoose.Schema({
  email: { type: String, unique: true },
  password: String,
});
const User = mongoose.model('User', userSchema);

// Message schema
const messageSchema = new mongoose.Schema({
  userId: String,
  message: String,
  sentiment: String,
  timestamp: Date,
});
const Message = mongoose.model('Message', messageSchema);

// Hugging Face setup
const hf = new HfInference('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');

// Socket.IO connection
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  socket.on('message', (msg) => {
    io.emit('message', msg); // Broadcast to all clients
  });
});

// Middleware to verify JWT
const authenticate = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    const decoded = jwt.verify(token, 'mysecret');
    req.userId = decoded.userId;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// Sign-up
app.post('/api/signup', async (req, res) => {
  const { email, password } = req.body;
  try {
    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ error: 'Email already exists' });
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({ email, password: hashedPassword });
    await user.save();
    const token = jwt.sign({ userId: user._id }, 'YOUR_JWT_SECRET', { expiresIn: '1h' });
    res.json({ token, userId: user._id });
  } catch (error) {
    res.status(500).json({ error: 'Sign-up failed' });
  }
});

// Login
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'User not found' });
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: 'Invalid password' });
    const token = jwt.sign({ userId: user._id }, 'mysecret12', { expiresIn: '1h' });
    res.json({ token, userId: user._id });
  } catch (error) {
    res.status(500).json({ error: 'Login failed' });
  }
});

// Send message
app.post('/api/send-message', authenticate, async (req, res) => {
  const { userId, message } = req.body;
  try {
    // Sentiment analysis
    const sentiment = await hf.textClassification({
      model: 'distilbert-base-uncased-finetuned-sst-2-english',
      inputs: message,
    });
    const sentimentLabel = sentiment[0].label;

    // Save to MongoDB
    const newMessage = new Message({
      userId,
      message,
      sentiment: sentimentLabel,
      timestamp: new Date(),
    });
    await newMessage.save();

    res.json({ message: 'Message sent', sentiment: sentimentLabel });
  } catch (error) {
    res.status(500).json({ error: 'Failed to send message' });
  }
});

server.listen(3000, () => console.log('Server running on http://localhost:3000'));