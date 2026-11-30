import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseQuizText } from "./quizParser";

describe("parseQuizText", () => {
  it("parses standard format with blank lines and trailing *", () => {
    const input = `
1. Чему равна сила тока при напряжении 12В и сопротивлении 4 Ом?
A) 3 А *
B) 48 А
C) 8 А
D) 16 А

2. Единица измерения сопротивления?
A) Вольт
B) Ампер
C) Ом +
D) Ватт
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].text, "Чему равна сила тока при напряжении 12В и сопротивлении 4 Ом?");
    assert.equal(res.questions[0].optionA, "3 А");
    assert.equal(res.questions[0].correctOption, "A");
    assert.equal(res.questions[0].correctDetected, true);
    assert.equal(res.questions[1].correctOption, "C");
    assert.equal(res.questions[1].correctDetected, true);
    assert.equal(res.warnings.length, 0);
  });

  it("parses questions WITHOUT blank lines between them", () => {
    const input = `
1. Сколько планет в Солнечной системе?
A) 7
B) 8 *
C) 9
D) 10
2. Ближайшая к Солнцу планета?
A) Венера
B) Марс
C) Меркурий *
D) Земля
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[1].text, "Ближайшая к Солнцу планета?");
    assert.equal(res.questions[1].correctOption, "C");
  });

  it("parses questions WITH extra blank lines between question and options (Word/Google Docs)", () => {
    const input = `
1. Сколько планет в Солнечной системе?

A) 7

B) 8

C) 9

D) 10

Ответ: B
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 1);
    assert.equal(res.questions[0].optionB, "8");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[0].correctDetected, true);
  });

  it("parses Cyrillic options А/Б/В/Г and maps Cyrillic answer keys accurately", () => {
    const input = `
Вопрос 1: Столица Казахстана?
А) Алматы
Б) Астана
В) Шымкент
Г) Караганда
Правильный ответ: Б

Вопрос 2: Самая длинная река в мире?
А. Волга
Б. Дунай
В. Нил
Г. Енисей
Ответ: В
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].optionB, "Астана");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[1].optionC, "Нил");
    assert.equal(res.questions[1].correctOption, "C");
  });

  it("parses ChatGPT markdown with title, bold correct answer, explanation, and global answer key", () => {
    const input = `
Тест по физике: Закон Ома

**1. Чему равна сила тока при U = 12 В и R = 4 Ом?**
A) **3 А**
B) 48 А
C) 8 А
D) 16 А
Объяснение: По закону Ома I = U / R = 12 / 4 = 3 А.

**2. Единица измерения сопротивления:**
**A)** Вольт
**B)** Ампер
**C)** Ом
**D)** Ватт

**Ответы:**
1. A
2. C
`;
    const res = parseQuizText(input);
    assert.equal(res.detectedTitle, "Тест по физике: Закон Ома");
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].text, "Чему равна сила тока при U = 12 В и R = 4 Ом?");
    assert.equal(res.questions[0].optionA, "3 А");
    assert.equal(res.questions[0].correctOption, "A");
    assert.equal(res.questions[0].correctDetected, true);
    assert.equal(res.questions[1].text, "Единица измерения сопротивления:");
    assert.equal(res.questions[1].optionC, "Ом");
    assert.equal(res.questions[1].correctOption, "C");
    assert.equal(res.questions[1].correctDetected, true);
  });

  it("parses inline options on a single line or 2-per-line with emojis", () => {
    const input = `
1. Столица Казахстана?
А) Алматы   Б) Астана ✅   В) Шымкент   Г) Караганда
2. Столица Японии? A) Сеул | B) Пекин | C) Токио ✓ | D) Бангкок
3. Цвет неба?
A) Красный; B) Синий (верный)
C) Зелёный; D) Жёлтый
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 3);
    assert.equal(res.questions[0].optionB, "Астана");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[1].text, "Столица Японии?");
    assert.equal(res.questions[1].optionC, "Токио");
    assert.equal(res.questions[1].correctOption, "C");
    assert.equal(res.questions[2].optionB, "Синий");
    assert.equal(res.questions[2].correctOption, "B");
  });

  it("handles multi-line questions, Russian initials in question text, and wrapped option lines", () => {
    const input = `
1. Прочитайте утверждение:
В. И. Ленин родился в 1870 году.
К какому веку относится это событие?
А) XVIII век
Б) XIX век (правильный
вариант ответа) *
В) XX век
Г) XXI век
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 1);
    assert.match(res.questions[0].text, /В\. И\. Ленин/);
    assert.match(res.questions[0].text, /К какому веку/);
    assert.equal(res.questions[0].optionB, "XIX век (правильный вариант ответа)");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[0].correctDetected, true);
  });

  it("parses numbered options 1) 2) 3) 4) and bullet options - / +", () => {
    const input = `
Вопрос 1. Сколько будет 2 + 2?
1) 3
2) 4 *
3) 5
4) 6

Вопрос 2. Сколько будет 3 * 3?
- 6
- 8
+ 9
- 12
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].optionB, "4");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[1].optionC, "9");
    assert.equal(res.questions[1].correctOption, "C");
  });

  it("parses answer keys written as text values (e.g. 'Ответ: Париж') and trailing inline key", () => {
    const input = `
1. Столица Франции?
A) Берлин
B) Париж
C) Мадрид
D) Рим
Ответ: Париж

2. Столица Италии?
A) Вена
B) Рим
C) Афины
D) Лиссабон

Ключи: 1-B, 2-B
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[1].correctOption, "B");
  });

  it("parses leading correct markers (*A), + B), [x] C))", () => {
    const input = `
1. Первый вопрос?
*A) Верно
B) Нет
C) Нет
D) Нет

2. Второй вопрос?
A) Нет
+ B) Верно
C) Нет
D) Нет

3. Третий вопрос?
A) Нет
B) Нет
[x] C) Верно
D) Нет
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 3);
    assert.equal(res.questions[0].correctOption, "A");
    assert.equal(res.questions[0].optionA, "Верно");
    assert.equal(res.questions[1].correctOption, "B");
    assert.equal(res.questions[2].correctOption, "C");
  });

  it("parses Excel / Google Sheets tab-separated tables", () => {
    const input = [
      "Вопрос\tA\tB\tC\tD\tОтвет",
      "Чему равна сила тока?\t3 А\t48 А\t8 А\t16 А\tA",
      "Единица сопротивления?\tВольт\tАмпер\tОм\tВатт\tC",
    ].join("\n");

    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].text, "Чему равна сила тока?");
    assert.equal(res.questions[0].correctOption, "A");
    assert.equal(res.questions[1].optionC, "Ом");
    assert.equal(res.questions[1].correctOption, "C");
  });

  it("parses unlabeled plain 5-line blocks separated by blank lines", () => {
    const input = `
Столица Казахстана?
Алматы
Астана *
Шымкент
Караганда

Столица Японии?
Сеул
Пекин
Токио +
Бангкок
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].optionB, "Астана");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[1].optionC, "Токио");
    assert.equal(res.questions[1].correctOption, "C");
  });

  it("flags questions whose correct answer was not detected instead of silently hiding it", () => {
    const input = `
1. Вопрос без пометки ответа?
A) Первый
B) Второй
C) Третий
D) Четвёртый
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 1);
    assert.equal(res.questions[0].correctDetected, false);
    assert.equal(res.warnings.length, 1);
  });

  it("keeps questions with 2-3 options and marks them incomplete instead of dropping them", () => {
    const input = `
1. Земля плоская?
A) Да
B) Нет *
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 1);
    assert.equal(res.questions[0].optionA, "Да");
    assert.equal(res.questions[0].optionB, "Нет");
    assert.equal(res.questions[0].optionC, "");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[0].incompleteOptions, true);
    assert.equal(res.warnings.length, 1);
  });

  it("handles inline options with trailing * and glued leading *", () => {
    const input = `
1. Первый?
A) 3 А *   B) 48 А   C) 8 А   D) 16 А
2. Второй?
A) 10   *B) 20   C) 30   D) 40
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].correctOption, "A");
    assert.equal(res.questions[0].optionA, "3 А");
    assert.equal(res.questions[1].correctOption, "B");
    assert.equal(res.questions[1].optionB, "20");
  });

  it("handles unnumbered consecutive questions without blank lines, CRLF, NBSP, and no spaces after )", () => {
    const input =
      "Сколько будет 2+2?\r\nA)3\r\nB)4*\r\nC)5\r\nD)6\r\n" +
      "Сколько\u00A0будет\u200B 3+3?\r\n(A) 5\r\n(B) 6 +\r\n(C) 7\r\n(D) 8";
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].optionB, "4");
    assert.equal(res.questions[0].correctOption, "B");
    assert.equal(res.questions[1].text, "Сколько будет 3+3?");
    assert.equal(res.questions[1].optionB, "6");
    assert.equal(res.questions[1].correctOption, "B");
  });

  it("handles standalone question numbers on separate line and descriptive global answer key", () => {
    const input = `
1.
Чему равна сила тока?
А) 3 А
Б) 48 А
В) 8 А
Г) 16 А

2.
Единица сопротивления?
А) Вольт
Б) Ампер
В) Ом
Г) Ватт

Ответы:
1) А — 3 А
2) В — Ом
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 2);
    assert.equal(res.questions[0].text, "Чему равна сила тока?");
    assert.equal(res.questions[0].correctOption, "A");
    assert.equal(res.questions[1].text, "Единица сопротивления?");
    assert.equal(res.questions[1].correctOption, "C");
  });

  it("parses real-world Russian quiz with blank line between question and Cyrillic options А-Г", () => {
    const input = `
1. Что такое информация?

А) Сведения об окружающем мире *
Б) Компьютерная программа
В) Устройство для хранения данных
Г) Электрический сигнал

2. Какие виды информации существуют?

А) Только текстовая
Б) Текстовая, графическая, звуковая и видеоинформация *
В) Только числовая
Г) Только звуковая

3. С помощью чего человек получает информацию?

А) Только с помощью зрения
Б) Только с помощью слуха
В) С помощью органов чувств *
Г) Только с помощью компьютера

4. Какое устройство используется для хранения информации?

А) Монитор
Б) Клавиатура
В) Мышь
Г) Флеш-накопитель *

5. Как называется процесс передачи информации от одного человека другому?

А) Общение *
Б) Вычисление
В) Редактирование
Г) Форматирование
`;
    const res = parseQuizText(input);
    assert.equal(res.questions.length, 5);
    assert.equal(res.warnings.length, 0);
    assert.deepEqual(
      res.questions.map((q) => q.correctOption),
      ["A", "B", "C", "D", "A"]
    );
    assert.equal(res.questions[0].optionA, "Сведения об окружающем мире");
    assert.equal(res.questions[3].optionD, "Флеш-накопитель");
  });
});
