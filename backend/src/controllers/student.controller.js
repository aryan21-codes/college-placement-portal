const prisma = require("../config/prisma");

exports.getStudents = async (req, res) => {
  try {
    const students = await prisma.student.findMany({
      include: {
        user: {
          select: {
            email: true
          }
        }
      }
    });

    res.json(students);
  } catch (error) {
    console.error("Error fetching students:", error);
    res.status(500).json({
      message: "Error fetching students"
    });
  }
};

exports.getStudentById = async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: {
        id: req.params.id
      },
      include: {
        user: {
          select: {
            email: true
          }
        }
      }
    });

    if (!student) {
      return res.status(404).json({
        message: "Student not found"
      });
    }

    res.json(student);
  } catch (error) {
    console.error("Error fetching student:", error);
    res.status(500).json({
      message: "Error fetching student"
    });
  }
};

exports.createStudent = async (req, res) => {
  try {
    const {
      email,
      password,
      usn,
      name,
      branch,
      batch,
      cgpa
    } = req.body;

    const student = await prisma.student.create({
      data: {
        usn,
        name,
        branch,
        batch: Number(batch),
        cgpa: Number(cgpa),
        user: {
          create: {
            email,
            password
          }
        }
      },
      include: {
        user: {
          select: {
            email: true
          }
        }
      }
    });

    res.status(201).json(student);
  } catch (error) {
    console.error("Error creating student:", error);
    res.status(500).json({
      message: "Error creating student. Check if email or USN already exists."
    });
  }
};

exports.updateStudent = async (req, res) => {
  try {
    const {
      usn,
      name,
      branch,
      batch,
      cgpa
    } = req.body;

    const student = await prisma.student.update({
      where: {
        id: req.params.id
      },
      data: {
        usn,
        name,
        branch,
        batch: batch !== undefined ? Number(batch) : undefined,
        cgpa: cgpa !== undefined ? Number(cgpa) : undefined
      },
      include: {
        user: {
          select: {
            email: true
          }
        }
      }
    });

    res.json(student);
  } catch (error) {
    console.error("Error updating student:", error);
    res.status(404).json({
      message: "Student not found or update failed"
    });
  }
};

exports.deleteStudent = async (req, res) => {
  try {
    const student = await prisma.student.delete({
      where: {
        id: req.params.id
      }
    });

    res.json({
      message: "Student deleted successfully",
      studentId: student.id
    });
  } catch (error) {
    console.error("Error deleting student:", error);
    res.status(404).json({
      message: "Student not found or delete failed"
    });
  }
};