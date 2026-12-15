import '@fontsource-variable/figtree';
import '@fontsource-variable/fraunces';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DesktopPet } from './DesktopPet';
import './styles/base.css';

// A mesma interface serve a janela principal e a janela transparente do Axy na barra de tarefas.
const isPet = window.location.hash.startsWith('#/mascot');
if (isPet) document.body.classList.add('floating');

createRoot(document.getElementById('root')!).render(<StrictMode>{isPet ? <DesktopPet /> : <App />}</StrictMode>);
