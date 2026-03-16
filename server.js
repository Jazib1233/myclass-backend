const express = require('express');
const path = require('path');
const cors = require('cors');
const fs = require('fs').promises;
const { spawn } = require('child_process');

const app = express();
const PORT = 3000;
const CLASSES_FILE = path.join(__dirname, 'classes.json');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Helper functions for file operations
async function loadClasses() {
  try {
    const data = await fs.readFile(CLASSES_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    // If file doesn't exist or is empty, return empty array
    return [];
  }
}

async function saveClasses(classes) {
  try {
    await fs.writeFile(CLASSES_FILE, JSON.stringify(classes, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving classes:', error);
    return false;
  }
}

// Scheduler function to check class times
async function checkClassTimes() {
  try {
    const classes = await loadClasses();
    const now = new Date();
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    
    console.log(`[${new Date().toLocaleTimeString()}] Checking class times... Current time: ${currentTime}`);

    for (const classItem of classes) {
      // Check if current time matches class time (within 1 minute window)
      if (classItem.classTime === currentTime && classItem.status !== 'completed' && classItem.status !== 'joining') {
        console.log(`🎯 Time to join class: ${classItem.className}`);
        
        // Update class status to 'joining'
        classItem.status = 'joining';
        await saveClasses(classes);
        
        // Open Zoom link in default browser
        openZoomLink(classItem.zoomLink, classItem.className);
        
        // After 2 minutes, update status to 'active'
        setTimeout(async () => {
          const updatedClasses = await loadClasses();
          const classToUpdate = updatedClasses.find(c => c.id === classItem.id);
          if (classToUpdate && classToUpdate.status === 'joining') {
            classToUpdate.status = 'active';
            await saveClasses(updatedClasses);
            console.log(`✅ Class ${classToUpdate.className} status updated to 'active'`);
          }
        }, 2 * 60 * 1000); // 2 minutes
      }
    }
  } catch (error) {
    console.error('Error in scheduler:', error);
  }
}

// Function to open Zoom link in default browser
function openZoomLink(url, className) {
  console.log(`🚀 Opening Zoom link for ${className}: ${url}`);
  
  let command;
  const platform = process.platform;
  
  if (platform === 'win32') {
    // Windows
    command = 'start';
    spawn(command, [url], { shell: true });
  } else if (platform === 'darwin') {
    // macOS
    command = 'open';
    spawn(command, [url]);
  } else {
    // Linux
    command = 'xdg-open';
    spawn(command, [url]);
  }
  
  console.log(`✅ Browser opened for ${className}`);
}

// Start the scheduler - check every minute
setInterval(checkClassTimes, 60 * 1000);

// Run once immediately on server start
checkClassTimes();

// Serve static files from frontend directory
app.use(express.static(path.join(__dirname, '../frontend')));

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Auto Class Joiner API is running' });
});

// Add a new class
app.post('/add-class', async (req, res) => {
  const { className, zoomLink, classTime } = req.body;
  
  if (!className || !zoomLink || !classTime) {
    return res.status(400).json({ 
      success: false, 
      message: 'Class name, Zoom link, and time are required' 
    });
  }

  try {
    const classes = await loadClasses();
    
    const newClass = {
      id: Date.now().toString(),
      className,
      zoomLink,
      classTime,
      status: 'upcoming',
      createdAt: new Date().toISOString()
    };

    classes.push(newClass);
    
    const saved = await saveClasses(classes);
    
    if (saved) {
      res.json({ 
        success: true, 
        message: 'Class added successfully',
        class: newClass
      });
    } else {
      res.status(500).json({ 
        success: false, 
        message: 'Failed to save class' 
      });
    }
  } catch (error) {
    console.error('Error adding class:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// Get all classes
app.get('/classes', async (req, res) => {
  try {
    const classes = await loadClasses();
    res.json(classes);
  } catch (error) {
    console.error('Error loading classes:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to load classes' 
    });
  }
});

// Delete a class
app.delete('/api/classes/:id', async (req, res) => {
  const { id } = req.params;
  
  try {
    const classes = await loadClasses();
    const classIndex = classes.findIndex(c => c.id === id);
    
    if (classIndex === -1) {
      return res.status(404).json({ 
        success: false, 
        message: 'Class not found' 
      });
    }

    classes.splice(classIndex, 1);
    
    const saved = await saveClasses(classes);
    
    if (saved) {
      res.json({ 
        success: true, 
        message: 'Class deleted successfully'
      });
    } else {
      res.status(500).json({ 
        success: false, 
        message: 'Failed to delete class' 
      });
    }
  } catch (error) {
    console.error('Error deleting class:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// Update class status
app.put('/api/classes/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  
  try {
    const classes = await loadClasses();
    const classItem = classes.find(c => c.id === id);
    
    if (!classItem) {
      return res.status(404).json({ 
        success: false, 
        message: 'Class not found' 
      });
    }

    classItem.status = status;
    
    const saved = await saveClasses(classes);
    
    if (saved) {
      res.json({ 
        success: true, 
        message: 'Class status updated successfully',
        class: classItem
      });
    } else {
      res.status(500).json({ 
        success: false, 
        message: 'Failed to update class status' 
      });
    }
  } catch (error) {
    console.error('Error updating class status:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// Default route - serve the frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Start server
app.listen(PORT, () => {
  console.log(`Auto Class Joiner server is running on http://localhost:${PORT}`);
  console.log('Dashboard available at: http://localhost:3000');
  console.log('🕐 Scheduler started - checking class times every minute');
  console.log('📅 Classes will be automatically joined at their scheduled times');
});
