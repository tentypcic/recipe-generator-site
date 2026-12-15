document.querySelectorAll('.picker input[type=file]').forEach(input => {
  const name = document.getElementById(input.getAttribute('aria-describedby'));
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (file) {
      name.textContent = file.name;
      input.title = file.name;
    }
  }, {
    capture: true
  });
});
