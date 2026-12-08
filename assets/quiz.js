// Reusable quiz widget. Markup contract:
// <div class="quiz">
//   <div class="quiz-question">...</div>
//   <button class="quiz-option" data-correct="true|false" data-feedback="...">...</button>
//   ...
//   <div class="quiz-feedback"></div>
// </div>
(function () {
  function initQuiz(quiz) {
    const options = quiz.querySelectorAll(".quiz-option");
    const feedback = quiz.querySelector(".quiz-feedback");
    let answered = false;

    options.forEach((opt) => {
      opt.addEventListener("click", () => {
        if (answered) return;
        answered = true;
        const correct = opt.dataset.correct === "true";

        options.forEach((o) => {
          o.disabled = true;
          if (o.dataset.correct === "true") o.classList.add("quiz-correct");
        });
        if (!correct) opt.classList.add("quiz-incorrect");

        if (feedback) {
          feedback.textContent =
            opt.dataset.feedback ||
            (correct ? "Correct." : "Not quite — see the highlighted answer.");
          feedback.classList.add("quiz-feedback-visible");
        }
      });
    });
  }

  document.querySelectorAll(".quiz").forEach(initQuiz);
})();
