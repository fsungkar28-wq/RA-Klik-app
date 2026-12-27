```python?code_reference&code_event_index=1
code = """// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDof6JhfE1I6T_QT0ivoIJhvbu5ALwWSxw",
  authDomain: "rach-klik.firebaseapp.com",
  databaseURL: "https://rach-klik-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "rach-klik",
  storageBucket: "rach-klik.firebasestorage.app",
  messagingSenderId: "178982350704",
  appId: "1:178982350704:web:561fa94852856972eda9b5",
  measurementId: "G-06VFFXHJV9"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

export { app, analytics, firebaseConfig };
"""

with open("firebase-config.js", "w", encoding="utf-8") as f:
    f.write(code)

print("Successfully created firebase-config.js")

```

```text?code_stdout&code_event_index=1
Successfully created firebase-config.js

```

File `firebase-config.js` kamu sudah siap
[file-tag: code-generated-file-b2d23459-9851-4373-9a21-0ee78c7ee732]

Saya sudah menyertakan `export { app, analytics, firebaseConfig };` di bagian akhir file agar bisa langsung di-*import* dari file JavaScript lain di proyekmu.
