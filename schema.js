export const typeDefs = `#graphql
  enum Role {
    TEACHER
    STUDENT
  }

  type User {
    id: ID!
    name: String!
    email: String!
    role: Role!
  }

  type Lesson {
    id: ID!
    title: String!
    content: String!
  }

  type Course {
    id: ID!
    title: String!
    description: String!
    teacher: User!
    lessons: [Lesson!]!
  }

  type Progress {
    course: Course!
    totalLessons: Int!
    completedLessons: Int!
    percent: Int!
    completedLessonIds: [ID!]!
  }

  type Query {
    me: User
    courses: [Course!]!
    course(id: ID!): Course
    myCourses: [Course!]!
    courseProgress(courseId: ID!): Progress!
  }

  type Mutation {
    signUp(name: String!, email: String!, password: String!, role: Role!): User!
    logIn(email: String!, password: String!): User!
    logOut: Boolean!
    createCourse(title: String!, description: String!): Course!
    addLesson(courseId: ID!, title: String!, content: String!): Course!
    enrollInCourse(courseId: ID!): Course!
    completeLesson(courseId: ID!, lessonId: ID!): Boolean!
  }
`
