import { ApolloServer } from '@apollo/server'
import { expressMiddleware } from '@as-integrations/express5'
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer'
import bcrypt from 'bcryptjs'
import express from 'express'
import http from 'http'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { typeDefs } from './schema.js'
import { User, Course, Enrollment } from './models.js'

//const databaseUrl = 'mongodb://127.0.0.1:27017/mini_lms'
const databaseUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/mini_lms'
const secret = process.env.JWT_SECRET || 'secret'
const cookieName = 'mini_lms_token'


function getToken(cookieText = '') {
  const loginCookie = cookieText.split(';').find(function (cookie) {
    return cookie.trim().startsWith(cookieName + '=')
  })

  if (!loginCookie) return null
  return decodeURIComponent(loginCookie.split('=')[1].trim())
}

const resolvers = {
  Query: {
    me: function (_, args, { user }) {
      return user
    },

    courses: function () {
      return Course.find().populate('teacher').exec()
    },

    course: function (_, { id }) {
      return Course.findById(id).populate('teacher').exec()
    },

    myCourses: async function (_, args, { user }) {
      if (!user) throw new Error('Please log in first')

      const enrollments = await Enrollment.find({ student: user._id }).populate({
        path: 'course',
        populate: { path: 'teacher' }
      })

      return enrollments.map(function (enrollment) {
        return enrollment.course
      })
    },

    courseProgress: async function (_, { courseId }, { user }) {
      if (!user) throw new Error('Please log in first')

      const enrollment = await Enrollment.findOne({
        student: user._id,
        course: courseId
      }).populate({
        path: 'course',
        populate: { path: 'teacher' }
      })

      if (!enrollment) throw new Error('you are not enrolled in this course')

      const total = enrollment.course.lessons.length
      const completed = enrollment.completedLessons.length
      let percent = 0

      if (total > 0) {
        percent = Math.round((completed / total) * 100)
      }

      return {
        course: enrollment.course,
        totalLessons: total,
        completedLessons: completed,
        percent: percent,
        completedLessonIds: enrollment.completedLessons.map(function (id) {
          return id.toString()
        })
      }
    }
  },

  Mutation: {
    signUp: async function (_, { name, email, password, role }) {
      const cleanEmail = email.toLowerCase()
      const oldUser = await User.findOne({ email: cleanEmail })

      if (oldUser) throw new Error('That email is already being used')

      const hashedPassword = await bcrypt.hash(password, 10)

      return User.create({
        name: name,
        email: cleanEmail,
        password: hashedPassword,
        role: role
      })
    },

    logIn: async function (_, { email, password }, { response }) {
      const user = await User.findOne({ email: email.toLowerCase() })

      if (!user) throw new Error('Email or password is not right')

      const passwordIsRight = await bcrypt.compare(password, user.password)
      if (!passwordIsRight) throw new Error('Email or password is not right')

      const token = jwt.sign({ userId: user._id.toString() }, secret, {
        expiresIn: '7d'
      })

     response.setHeader(
     'Set-Cookie',
      `${cookieName}=${encodeURIComponent(token)}`
      )
      return user
    },

    logOut: function (_, args, { response }) {
    
      response.setHeader('Set-Cookie', `${cookieName}=`)

      return true
    },

    createCourse: async function (_, { title, description }, { user }) {
      if (!user) throw new Error('Please log in first')
      if (user.role !== 'TEACHER') throw new Error('Only teachers can make courses')

      return Course.create({
        title: title,
        description: description,
        teacher: user._id,
        lessons: []
      })
    },

    addLesson: async function (_, { courseId, title, content }, { user }) {
      if (!user) throw new Error('please log in first')
      if (user.role !== 'TEACHER') throw new Error('Only teachers can add lessons')

      const course = await Course.findById(courseId)
      if (!course) throw new Error('Course was not found')

      if (course.teacher.toString() !== user._id.toString()) {
        throw new Error('This course belongs to another teacher')
      }

      course.lessons.push({ title: title, content: content })
      await course.save()

      return course.populate('teacher')
    },

    enrollInCourse: async function (_, { courseId }, { user }) {
      if (!user) throw new Error('Please log in first')
      if (user.role !== 'STUDENT') throw new Error('Only students can join courses')

      const course = await Course.findById(courseId)
      if (!course) throw new Error('Course was not found')

      const oldEnrollment = await Enrollment.findOne({
        student: user._id,
        course: courseId
      })

      if (!oldEnrollment) {
        await Enrollment.create({
          student: user._id,
          course: courseId,
          completedLessons: []
        })
      }

      return course.populate('teacher')
    },

    completeLesson: async function (_, { courseId, lessonId }, { user }) {
      if (!user) throw new Error('Please log in first')
      if (user.role !== 'STUDENT') throw new Error('Only students can finish lessons')

      const enrollment = await Enrollment.findOne({
        student: user._id,
        course: courseId
      })

      if (!enrollment) throw new Error('Join the course before finishing a lesson')

      const course = await Course.findById(courseId)
      if (!course) throw new Error('Course was not found')

      const lesson = course.lessons.find(function (oneLesson) {
        return oneLesson._id.toString() === lessonId
      })

      if (!lesson) throw new Error('Lesson was not found in this course')

      const alreadyDone = enrollment.completedLessons.some(function (id) {
        return id.toString() === lessonId
      })

      if (!alreadyDone) {
        enrollment.completedLessons.push(lessonId)
        await enrollment.save()
      }

      return true
    }
  }
}

await mongoose.connect(databaseUrl)
console.log('Connected to MongoDB')

const app = express()
const httpServer = http.createServer(app)
const server = new ApolloServer({
  typeDefs: typeDefs,
  resolvers: resolvers,
  plugins: [ApolloServerPluginDrainHttpServer({ httpServer: httpServer })]
})

await server.start()
app.use(express.json())

app.use('/graphql', expressMiddleware(server, {
  context: async function ({ req, res }) {
    let user = null
    const token = getToken(req.headers.cookie)

    if (token) {
      try {
        const tokenData = jwt.verify(token, secret)
        user = await User.findById(tokenData.userId)
      } catch {
        user = null
      }
    }

    return { user: user, response: res }
  }
}))

app.use(express.static('public'))

// httpServer.listen(4000, function () {
//   console.log('Website is ready at http://localhost:4000')
//   console.log('GraphQL API is ready at http://localhost:4000/graphql')
// })


const port = process.env.PORT || 4000

httpServer.listen(port, '0.0.0.0', function () {
  console.log(`Website is ready at http://localhost:${port}`)
  console.log(`GraphQL API is ready at http://localhost:${port}/graphql`)
})