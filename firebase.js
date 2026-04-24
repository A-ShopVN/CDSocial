  // Import the functions you need from the SDKs you need
  import { initializeApp } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-app.js";
  import { getAnalytics } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-analytics.js";
  // TODO: Add SDKs for Firebase products that you want to use
  // https://firebase.google.com/docs/web/setup#available-libraries

  // Your web app's Firebase configuration
  // For Firebase JS SDK v7.20.0 and later, measurementId is optional
  const firebaseConfig = {
    apiKey: "AIzaSyAyfHC7F7-q2g6Ciw59BKWbYifFK6VPuWM",
    authDomain: "cd-social.firebaseapp.com",
    projectId: "cd-social",
    storageBucket: "cd-social.firebasestorage.app",
    messagingSenderId: "22843025332",
    appId: "1:22843025332:web:c356bed841ba86afd634e1",
    measurementId: "G-VP74VT5XT6"
  };

  // Initialize Firebase
  const app = initializeApp(firebaseConfig);
  const analytics = getAnalytics(app);
