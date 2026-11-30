import { mount } from 'svelte'
import '@fontsource-variable/ibm-plex-sans/wght.css'
import './app.css'
import ThemeToggle from './components/ThemeToggle.svelte'

mount(ThemeToggle, { target: document.getElementById('theme-toggle')! })
