import { useState, useEffect } from "react";
import { db } from "../config/firebase";
import { collection, query, onSnapshot } from "firebase/firestore";

export function useBiblosData() {
  const [entities, setEntities] = useState([]);
  const [status, setStatus] = useState("loading"); // loading, connected, error
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    const start = async () => {
      try {
        const q = query(collection(db, "entities"));
        if (!active) return;

        unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            const data = snapshot.docs.map((doc) => ({
              id: doc.id,
              ...doc.data(),
            }));
            setEntities(data);
            setStatus("connected");
          },
          (err) => {
            console.error("Firestore Error:", err);
            setStatus("error");
            setErrorMsg(err.message);
          }
        );
      } catch (err) {
        console.error("Setup Error:", err);
        if (active) {
          setStatus("error");
          setErrorMsg(err.message);
        }
      }
    };

    start();

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { entities, status, errorMsg };
}
