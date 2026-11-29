import { mount } from 'svelte'
// Self-hosted: Vite bundles the font files, so no request leaves the app's origin.
import '@fontsource-variable/ibm-plex-sans/wght.css'
import './app.css'
import App from './App.svelte'

const target = document.getElementById('app')!
// Drop index.html's static loading screen; App renders the same one in its place.
target.replaceChildren()

const app = mount(App, { target })

export default app
