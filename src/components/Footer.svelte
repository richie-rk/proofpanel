<!-- New tabs, so following a link never discards what's in the editor. -->
<footer class="footer">
  <p>
    Runs entirely in your browser, powered by
    <a href="https://writewithharper.com" target="_blank" rel="noreferrer">Harper</a>, a local grammar engine.
  </p>
  <a href="https://github.com/richie-rk/proofpanel" target="_blank" rel="noreferrer">Source on GitHub</a>
</footer>

<style>
  .footer {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 16px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
    font-size: 0.8125rem;
    color: var(--muted);
  }

  p {
    margin: 0;
  }

  a {
    color: inherit;
    text-decoration-color: var(--border);
    text-underline-offset: 3px;
  }

  a:hover {
    color: var(--text);
    text-decoration-color: currentColor;
  }
</style>
