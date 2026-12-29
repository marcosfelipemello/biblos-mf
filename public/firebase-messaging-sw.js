/* global importScripts, firebase, clients */

// Service Worker do Firebase Cloud Messaging para Biblos MF
// Convive com o service worker do vite-plugin-pwa (arquivos e escopos separados)

importScripts("https://www.gstatic.com/firebasejs/12.7.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.7.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCG8j-KgPOLIVdTTCmiGtQA7VVT_5ysFM8",
  authDomain: "banco-de-dados---dho.firebaseapp.com",
  projectId: "banco-de-dados---dho",
  storageBucket: "banco-de-dados---dho.firebasestorage.app",
  messagingSenderId: "688145715081",
  appId: "1:688145715081:web:e17c953b50424da5a41b58",
  measurementId: "G-N3SWSYDHM3",
});

const messaging = firebase.messaging();

function destinoDaNotificacao(dados) {
  const tipo = dados?.tipo || "";
  if (tipo === "pao-diario") return "/?destino=manna";
  if (tipo === "casal-concluiu" || tipo === "casal-do-dia")
    return "/?destino=casais";
  if (tipo === "salvacao-do-dia") return "/?destino=salvacao-30";
  if (tipo === "plano-parado" && dados?.planId) {
    return `/?destino=plano&planId=${encodeURIComponent(dados.planId)}`;
  }
  return "/";
}

// O servidor manda SÓ dados (sem o bloco `notification`), de propósito: assim
// quem desenha o aviso é só este arquivo, uma vez. Retornar a Promise mantém o
// service worker vivo até o aviso ser exibido.
messaging.onBackgroundMessage((payload) => {
  const dados = payload.data || {};
  const title = dados.title || "Biblos";
  const options = {
    body: dados.body || "",
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: dados.tipo || "biblos",
    data: dados,
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = destinoDaNotificacao(event.notification.data);
  const urlCompleta = new URL(destino, self.location.origin).href;

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url && client.url.startsWith(self.location.origin)) {
            if ("navigate" in client && destino !== "/") {
              return client.navigate(urlCompleta).then((c) => c?.focus());
            }
            if ("focus" in client) {
              return client.focus();
            }
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(urlCompleta);
        }
      })
  );
});
