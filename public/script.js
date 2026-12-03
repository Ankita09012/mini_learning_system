
const apiUrl = '/graphql'

let user = null
let signupMode = false
let courses = []
let joinedCourseIds = []
let progress = {}

async function sendQuery(query, variables = {}) {
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({
      query: query,
      variables: variables
    })
  })

  const result = await response.json()

  if (result.errors) {
    throw new Error(result.errors[0].message)
  }

  return result.data
}

function cleanText(text) {
  return String(text || '').replace(/[&<>"']/g, function (letter) {
    const characters = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }

    return characters[letter]
  })
}


function setMessage(id, text, isSuccess = false) {
  const message = document.getElementById(id)

  message.textContent = text
  message.classList.toggle('success', isSuccess)
}

function showAccountForm(isSignup) {
  signupMode = isSignup

  document.getElementById('form-title').textContent =
    isSignup ? 'Sign up' : 'Log in'

  document.getElementById('account-button').textContent =
    isSignup ? 'Create account' : 'Log in'

  document.getElementById('name-row').classList.toggle('hidden', !isSignup)
  document.getElementById('role-row').classList.toggle('hidden', !isSignup)
  document.querySelector('[name="name"]').required = isSignup

  document.getElementById('login-tab').classList.toggle('selected', !isSignup)
  document.getElementById('signup-tab').classList.toggle('selected', isSignup)
  document.getElementById('signup-tab').classList.toggle('plain-button', !isSignup)
  document.getElementById('login-tab').classList.toggle('plain-button', isSignup)

  setMessage('login-message', '')
}

async function submitAccountForm(event) {
  event.preventDefault()

  const form = new FormData(event.target)
  const email = form.get('email')
  const password = form.get('password')

  try {
    if (signupMode) {
      await sendQuery(
        `mutation(
          $name: String!,
          $email: String!,
          $password: String!,
          $role: Role!
        ) {
          signUp(
            name: $name,
            email: $email,
            password: $password,
            role: $role
          ) {
            id
          }
        }`,
        {
          name: form.get('name'),
          email: email,
          password: password,
          role: form.get('role')
        }
      )
    }

    const data = await sendQuery(
      `mutation(
        $email: String!,
        $password: String!
      ) {
        logIn(
          email: $email,
          password: $password
        ) {
          id
          name
          role
        }
      }`,
      {
        email: email,
        password: password
      }
    )

    user = data.logIn

    document.getElementById('login-box').classList.add('hidden')
    document.getElementById('app-box').classList.remove('hidden')

    showUser()
    await loadCourses()
  } catch (error) {
    setMessage('login-message', error.message)
  }
}

function showUser() {
  const area = document.getElementById('user-area')

  area.innerHTML =
    cleanText(user.name) +
    ' <button id="logout-button" class="plain-button">Log out</button>'

  document
    .getElementById('logout-button')
    .addEventListener('click', logOut)

  document
    .getElementById('teacher-tools')
    .classList.toggle('hidden', user.role !== 'TEACHER')
}

async function logOut() {
  await sendQuery(
    `mutation {
      logOut
    }`
  )

  user = null

  document.getElementById('user-area').innerHTML = ''
  document.getElementById('app-box').classList.add('hidden')
  document.getElementById('login-box').classList.remove('hidden')

  showAccountForm(false)
}

async function loadCourses() {
  const data = await sendQuery(
    `query {
      courses {
        id
        title
        description
        teacher {
          id
          name
        }
        lessons {
          id
          title
          content
        }
      }
      myCourses {
        id
      }
    }`
  )

  courses = data.courses

  joinedCourseIds = data.myCourses.map(function (course) {
    return course.id
  })

  progress = {}

  if (user.role === 'STUDENT') {
    for (const courseId of joinedCourseIds) {
      const result = await sendQuery(
        `query($id: ID!) {
          courseProgress(courseId: $id) {
            percent
            completedLessonIds
          }
        }`,
        {
          id: courseId
        }
      )

      progress[courseId] = result.courseProgress
    }
  }

  showCourses()
}

function showCourses() {
  const isTeacher = user.role === 'TEACHER'
  let visibleCourses = courses

  if (isTeacher) {
    visibleCourses = courses.filter(function (course) {
      return course.teacher.id === user.id
    })
  }

  document.getElementById('course-heading').textContent =
    isTeacher ? 'Your courses' : 'Available courses'

  const list = document.getElementById('course-list')

  if (visibleCourses.length === 0) {
    list.innerHTML = '<div class="box">There are no courses yet.</div>'
    return
  }

  list.innerHTML = visibleCourses.map(function (course) {
    const isJoined = joinedCourseIds.includes(course.id)
    const courseProgress = progress[course.id]

    let html = '<div class="course">'
    html += '<h2>' + cleanText(course.title) + '</h2>'
    html += '<p>' + cleanText(course.description) + '</p>'
    html += '<p class="small">Teacher: ' +
      cleanText(course.teacher.name) + '</p>'

    if (!isTeacher && !isJoined) {
      html += '<button data-join="' + cleanText(course.id) +
        '">Join course</button>'
    }

    if (isJoined) {
      const percent = courseProgress ? courseProgress.percent : 0

      html += '<p>Progress: ' + percent + '%</p>'
      html += '<div class="progress">'
      html += '<div class="progress-bar" style="width:' + percent + '%"></div>'
      html += '</div>'
    }

    html += '<h3>Lessons</h3>'

    if (course.lessons.length === 0) {
      html += '<p class="small">No lessons yet.</p>'
    }

    course.lessons.forEach(function (lesson) {
      const isDone =
        courseProgress &&
        courseProgress.completedLessonIds.includes(lesson.id)

      html += '<div class="lesson">'
      html += '<strong>' + cleanText(lesson.title) + '</strong>'
      html += '<p>' + cleanText(lesson.content) + '</p>'

      if (!isTeacher && isJoined) {
        if (isDone) {
          html += '<span>Completed</span>'
        } else {
          html += '<button data-finish="' +
            cleanText(course.id) +
            '|' +
            cleanText(lesson.id) +
            '">Mark as completed</button>'
        }
      }

      html += '</div>'
    })

    if (isTeacher) {
      html += '<form class="lesson-form form" data-course="' +
        cleanText(course.id) +
        '">'

      html += '<h3>Add a lesson</h3>'
      html += '<label>Lesson name<input name="title" required></label>'
      html += '<label>Lesson content<textarea name="content" required></textarea></label>'
      html += '<button type="submit">Add lesson</button>'
      html += '</form>'
    }

    html += '</div>'
    return html
  }).join('')
}

async function handleCourseClick(event) {
  if (event.target.dataset.join) {
    await sendQuery(
      `mutation($id: ID!) {
        enrollInCourse(courseId: $id) {
          id
        }
      }`,
      {
        id: event.target.dataset.join
      }
    )

    await loadCourses()
  }

  if (event.target.dataset.finish) {
    const ids = event.target.dataset.finish.split('|')

    await sendQuery(
      `mutation(
        $course: ID!,
        $lesson: ID!
      ) {
        completeLesson(
          courseId: $course,
          lessonId: $lesson
        )
      }`,
      {
        course: ids[0],
        lesson: ids[1]
      }
    )

    await loadCourses()
  }
}

async function makeCourse(event) {
  event.preventDefault()

  const form = new FormData(event.target)

  await sendQuery(
    `mutation(
      $title: String!,
      $description: String!
    ) {
      createCourse(
        title: $title,
        description: $description
      ) {
        id
      }
    }`,
    {
      title: form.get('title'),
      description: form.get('description')
    }
  )

  event.target.reset()

  setMessage('course-message', 'Course created.', true)
  await loadCourses()
}

//adding lesson to course
async function addLesson(event) {
  event.preventDefault()

  const form = new FormData(event.target)

  await sendQuery(
    `mutation(
      $id: ID!,
      $title: String!,
      $content: String!
    ) {
      addLesson(
        courseId: $id,
        title: $title,
        content: $content
      ) {
        id
      }
    }`,
    {
      id: event.target.dataset.course,
      title: form.get('title'),
      content: form.get('content')
    }
  )

  await loadCourses()
}


async function startApp() {
  document
    .getElementById('login-tab')
    .addEventListener('click', function () {
      showAccountForm(false)
    })

  document
    .getElementById('signup-tab')
    .addEventListener('click', function () {
      showAccountForm(true)
    })

  document
    .getElementById('account-form')
    .addEventListener('submit', submitAccountForm)

  document
    .getElementById('course-form')
    .addEventListener('submit', function (event) {
      makeCourse(event).catch(function (error) {
        setMessage('course-message', error.message)
      })
    })

  document
    .getElementById('course-list')
    .addEventListener('click', function (event) {
      handleCourseClick(event).catch(function (error) {
        alert(error.message)
      })
    })

  document
    .getElementById('course-list')
    .addEventListener('submit', function (event) {
      if (event.target.classList.contains('lesson-form')) {
        addLesson(event).catch(function (error) {
          alert(error.message)
        })
      }
    })

  try {
    const data = await sendQuery(
      `query {
        me {
          id
          name
          role
        }
      }`
    )

    if (data.me) {
      user = data.me

      document.getElementById('login-box').classList.add('hidden')
      document.getElementById('app-box').classList.remove('hidden')

      showUser()
      await loadCourses()
    }
  } catch (error) {
    setMessage(
      'login-message',
      'Could not connect to the server. Start the app and refresh this page.'
    )
  }
}

startApp()