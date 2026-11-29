import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'

const target = document.getElementById('app')!
// Drop index.html's static loading screen; App renders the same one in its place.
target.replaceChildren()

const app = mount(App, { target })

export default app
