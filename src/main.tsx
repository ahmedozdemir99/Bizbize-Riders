import {useEffect,useState} from 'react';
import {getDeviceId} from './services/supabase';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import Pilot from './Pilot';
import {PILOT_URL} from './services/pilot';
import './index.css';

const lockedCallOnly=window.location.pathname==='/riders-locked-call.html';
if (!lockedCallOnly && import.meta.env.MODE!=='android' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('SW registration failed: ', err);
    });
  });
}

function IdentityRoot(){
  const [id,setId]=useState(getDeviceId);
  useEffect(()=>{
    const update=()=>setId(getDeviceId());
    window.addEventListener('rider:identity-changed',update);window.addEventListener('storage',update);
    return()=>{window.removeEventListener('rider:identity-changed',update);window.removeEventListener('storage',update);};
  },[]);
  return <App key={id}/>;
}
createRoot(document.getElementById('root')!).render(lockedCallOnly ? <Pilot lockedCallOnly/> : PILOT_URL ? <Pilot/> : <IdentityRoot/>);
