const testData = { parteComun: [], parteEspecifica: [], aranjuez: [] };

// --- VARIABLES GLOBALES ---
let currentTest = null;
let currentQuestionIndex = 0;
let score = 0;
let testQueue = []; // Cola de objetos de test ya cargados
let currentQueueIndex = 0;
let awaitingNextTest = false;
let currentMenu = 'main';
let currentPartTopics = [];
let currentPartTitle = '';
let currentTopic = null;
let currentGeneralTests = [];
let currentGeneralTitle = '';
let testsLoaded = false;
let testsLoadError = null;

// Referencias al DOM
const mainMenu = document.getElementById('main-menu');
const topicMenu = document.getElementById('topic-menu');
const testContainer = document.getElementById('test-container');
const testTitle = document.getElementById('test-title');
const topicMenuTitle = document.getElementById('topic-menu-title');
const progress = document.getElementById('progress');
const questionText = document.getElementById('question-text');
const optionsContainer = document.getElementById('options-container');
const topicButtons = document.getElementById('topic-buttons');
const topicEmpty = document.getElementById('topic-empty');
const btnNext = document.getElementById('btn-next');
const btnCheck = document.getElementById('btn-check');
const btnBack = document.getElementById('btn-back');
const container = document.querySelector('.container');
const topicDocs = document.getElementById('topic-docs');
const btnOpenPdf = document.getElementById('btn-open-pdf');
const pdfContainer = document.getElementById('pdf-container');
const pdfTitle = document.getElementById('pdf-title');
const pdfSelect = document.getElementById('pdf-select');
const pdfPages = document.getElementById('pdf-pages');
const btnClosePdf = document.getElementById('btn-close-pdf');

if (typeof pdfjsLib !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
} else {
    console.error('No se pudo cargar el visor de PDF.');
}

// --- LÓGICA DE LA INTERFAZ ---

function showMenu() {
    mainMenu.classList.remove('hidden');
    topicMenu.classList.add('hidden');
    testContainer.classList.add('hidden');
    pdfContainer.classList.add('hidden');
    container.classList.remove('pdf-open');
    btnNext.classList.add('hidden');
    btnCheck.classList.remove('hidden');
    awaitingNextTest = false;
    currentMenu = 'main';
}

function showTopicMenu(topics, title) {
    currentPartTopics = topics;
    currentPartTitle = title;
    currentMenu = 'topics';
    mainMenu.classList.add('hidden');
    topicMenu.classList.remove('hidden');
    testContainer.classList.add('hidden');
    pdfContainer.classList.add('hidden');
    container.classList.remove('pdf-open');
    topicDocs.classList.add('hidden');
    topicMenuTitle.textContent = title;
    document.getElementById('btn-topics-back').textContent = 'Volver';
    topicButtons.replaceChildren();
    topicEmpty.textContent = 'Todavía no hay tests disponibles en esta sección.';
    topicEmpty.classList.toggle('hidden', topics.length > 0);

    topics.forEach(topic => {
        const button = document.createElement('button');
        const testCount = topic.pdfTests.length + 1;
        button.textContent = `${topic.title} (${testCount} ${testCount === 1 ? 'test' : 'tests'})`;
        button.addEventListener('click', () => showTopicTestMenu(topic));
        topicButtons.appendChild(button);
    });
}

function showTestButtons(tests, labelForTest) {
    topicButtons.replaceChildren();
    topicEmpty.classList.toggle('hidden', tests.length > 0);
    tests.forEach(test => {
        const button = document.createElement('button');
        button.textContent = `${labelForTest(test)} (${test.questions.length} preguntas)`;
        button.addEventListener('click', () => startSection([test]));
        topicButtons.appendChild(button);
    });
}

function showTopicTestMenu(topic) {
    currentTopic = topic;
    currentMenu = 'topic-tests';
    mainMenu.classList.add('hidden');
    topicMenu.classList.remove('hidden');
    testContainer.classList.add('hidden');
    pdfContainer.classList.add('hidden');
    container.classList.remove('pdf-open');
    topicMenuTitle.textContent = topic.title;
    document.getElementById('btn-topics-back').textContent = 'Volver a temas';

    const topicPdfs = Array.isArray(topic.pdfs) ? topic.pdfs : [];
    topicDocs.classList.toggle('hidden', topicPdfs.length === 0);
    pdfSelect.replaceChildren();
    topicPdfs.forEach((pdfPath, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = pdfLabel(pdfPath);
        pdfSelect.appendChild(option);
    });

    const topicTest = { ...topic.baseTest, menuTitle: 'Test del tema' };
    topicEmpty.textContent = 'Este tema no tiene un PDF de test disponible.';
    showTestButtons(
        [topicTest, ...topic.pdfTests],
        test => test.menuTitle || test.title
    );
    if (topic.pdfTests.length === 0) topicEmpty.classList.remove('hidden');
}

function showGeneralTestMenu(tests, title) {
    currentGeneralTests = tests;
    currentGeneralTitle = title;
    currentMenu = 'general-tests';
    mainMenu.classList.add('hidden');
    topicMenu.classList.remove('hidden');
    testContainer.classList.add('hidden');
    pdfContainer.classList.add('hidden');
    container.classList.remove('pdf-open');
    topicDocs.classList.add('hidden');
    topicMenuTitle.textContent = title;
    document.getElementById('btn-topics-back').textContent = 'Volver';
    topicEmpty.textContent = 'Todavía no hay tests disponibles en esta sección.';
    showTestButtons(tests, test => test.title);
}

function shuffle(items) {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index--) {
        const randomIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
    }
    return shuffled;
}

function pdfLabel(pdfPath) {
    const fileName = pdfPath.split('/').pop();
    return fileName.replace(/\.pdf$/i, '').replace(/[.\s]+$/, '');
}

let pdfRenderToken = 0;

function showPdfStatus(message) {
    const status = document.createElement('p');
    status.className = 'pdf-status';
    status.textContent = message;
    pdfPages.replaceChildren(status);
}

async function renderPdf(pdfPath) {
    const token = ++pdfRenderToken;
    showPdfStatus('Cargando PDF…');

    try {
        const pdf = await pdfjsLib.getDocument(encodeURI(pdfPath)).promise;
        if (token !== pdfRenderToken) return;

        pdfPages.replaceChildren();
        const ratio = window.devicePixelRatio || 1;
        const availableWidth = (pdfPages.clientWidth || 900) - 24;

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
            const page = await pdf.getPage(pageNumber);
            if (token !== pdfRenderToken) return;

            const baseViewport = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: availableWidth / baseViewport.width });
            const canvas = document.createElement('canvas');
            canvas.className = 'pdf-page';
            canvas.width = Math.floor(viewport.width * ratio);
            canvas.height = Math.floor(viewport.height * ratio);
            const renderTask = page.render({
                canvasContext: canvas.getContext('2d'),
                viewport,
                ...(ratio === 1 ? {} : { transform: [ratio, 0, 0, ratio, 0, 0] })
            });
            await renderTask.promise;
            if (token !== pdfRenderToken) return;
            pdfPages.appendChild(canvas);
        }
    } catch (error) {
        if (token !== pdfRenderToken) return;
        console.error('Error al mostrar el PDF:', error);
        showPdfStatus('No se pudo mostrar el PDF.');
    }
}

function loadSelectedPdf() {
    const pdfs = currentTopic && Array.isArray(currentTopic.pdfs) ? currentTopic.pdfs : [];
    if (pdfs.length === 0) return;
    const index = Math.min(Number(pdfSelect.value) || 0, pdfs.length - 1);
    pdfSelect.value = String(index);
    pdfTitle.textContent = currentTopic.title;
    renderPdf(pdfs[index]);
}

function openPdfViewer() {
    const pdfs = currentTopic && Array.isArray(currentTopic.pdfs) ? currentTopic.pdfs : [];
    if (pdfs.length === 0) {
        alert('Este tema no tiene un PDF disponible.');
        return;
    }
    pdfSelect.classList.toggle('hidden', pdfs.length < 2);
    mainMenu.classList.add('hidden');
    topicMenu.classList.add('hidden');
    testContainer.classList.add('hidden');
    pdfContainer.classList.remove('hidden');
    container.classList.add('pdf-open');
    loadSelectedPdf();
}

function closePdfViewer() {
    pdfRenderToken++;
    pdfContainer.classList.add('hidden');
    container.classList.remove('pdf-open');
    pdfPages.replaceChildren();
    topicMenu.classList.remove('hidden');
}

function returnToPreviousMenu() {
    if (currentMenu === 'topic-tests' && currentTopic) {
        showTopicTestMenu(currentTopic);
    } else if (currentMenu === 'general-tests') {
        showGeneralTestMenu(currentGeneralTests, currentGeneralTitle);
    } else {
        showMenu();
    }
}

function startTest(test) {
    if (!test || !Array.isArray(test.questions) || test.questions.length === 0) {
        alert('Este test no tiene preguntas disponibles.');
        returnToPreviousMenu();
        return;
    }
    currentTest = {
        ...test,
        questions: shuffle(test.questions).map(question => {
            const options = shuffle(question.options.map((text, index) => ({ text, index })));
            return {
                ...question,
                options: options.map(option => option.text),
                correct: options.findIndex(option => option.index === question.correct)
            };
        })
    };
    currentQuestionIndex = 0;
    score = 0;
    awaitingNextTest = false;
    mainMenu.classList.add('hidden');
    topicMenu.classList.add('hidden');
    testContainer.classList.remove('hidden');
    pdfContainer.classList.add('hidden');
    container.classList.remove('pdf-open');
    testTitle.textContent = currentTest.title;
    optionsContainer.classList.remove('answered');
    loadQuestion();
}

function loadQuestion() {
    const q = currentTest.questions[currentQuestionIndex];
    progress.textContent = `Pregunta ${currentQuestionIndex + 1} de ${currentTest.questions.length}`;
    questionText.textContent = q.q;
    optionsContainer.innerHTML = '';
    btnCheck.classList.remove('hidden');
    btnNext.classList.add('hidden');

    q.options.forEach((option, index) => {
        const optionDiv = document.createElement('div');
        optionDiv.className = 'option';
        optionDiv.textContent = option;
        optionDiv.dataset.index = index;
        optionDiv.addEventListener('click', () => selectOption(optionDiv));
        optionsContainer.appendChild(optionDiv);
    });
}

function selectOption(selectedDiv) {
    if (optionsContainer.classList.contains('answered')) return;
    const currentSelected = optionsContainer.querySelector('.selected');
    if (currentSelected) currentSelected.classList.remove('selected');
    selectedDiv.classList.add('selected');
}

function checkAnswer() {
    const selected = optionsContainer.querySelector('.selected');
    if (!selected) {
        alert('Por favor, selecciona una respuesta.');
        return;
    }

    const selectedIndex = parseInt(selected.dataset.index);
    const correctIndex = currentTest.questions[currentQuestionIndex].correct;

    optionsContainer.classList.add('answered');
    btnCheck.classList.add('hidden');

    Array.from(optionsContainer.children).forEach((optionDiv, index) => {
        if (index === correctIndex) {
            optionDiv.classList.add('correct');
        } else if (index === selectedIndex) {
            optionDiv.classList.add('incorrect');
        }
    });

    if (selectedIndex === correctIndex) {
        score++;
    }

    if (currentQuestionIndex < currentTest.questions.length - 1) {
        btnNext.textContent = 'Siguiente Pregunta';
    } else {
        btnNext.textContent = 'Finalizar Test';
    }
    btnNext.classList.remove('hidden');
}

function finishTest() {
    let message = `Test finalizado. Tu puntuación es: ${score} de ${currentTest.questions.length}.\n\n`;
    if (score === currentTest.questions.length) message += "¡Excelente! Has acertado todas.";
    else if (score >= currentTest.questions.length / 2) message += "¡Buen trabajo! Has aprobado.";
    else message += "Necesitas repasar este tema.";
    alert(message);

    if (currentQueueIndex < testQueue.length - 1) {
        awaitingNextTest = true;
        btnNext.textContent = 'Siguiente Test';
    } else {
        alert("Has completado todos los test de esta sección.");
        returnToPreviousMenu();
    }
}

function nextQuestion() {
    if (currentQuestionIndex < currentTest.questions.length - 1) {
        currentQuestionIndex++;
        optionsContainer.classList.remove('answered');
        loadQuestion();
    } else {
        finishTest();
    }
}

function handleNextClick() {
    if (awaitingNextTest) {
        currentQueueIndex++;
        startTest(testQueue[currentQueueIndex]);
        return;
    }
    nextQuestion();
}

function startSection(tests) {
    testQueue = tests || [];
    currentQueueIndex = 0;
    if (testQueue.length === 0) {
        alert('Esta sección todavía no tiene tests disponibles.');
        returnToPreviousMenu();
        return;
    }
    startTest(testQueue[0]);
}

async function loadTest(path) {
    const response = await fetch(path);
    if (!response.ok) {
        throw new Error(`No se pudo cargar ${path} (${response.status}).`);
    }

    const test = await response.json();
    if (!test.title || !Array.isArray(test.questions) || test.questions.length === 0) {
        throw new Error(`${path} debe contener un título y preguntas.`);
    }
    test.questions.forEach((question, index) => {
        if (typeof question.q !== 'string' || !question.q.trim() ||
            !Array.isArray(question.options) || question.options.length < 2 ||
            question.options.some(option => typeof option !== 'string' || !option.trim()) ||
            !Number.isInteger(question.correct) ||
            question.correct < 0 || question.correct >= question.options.length) {
            throw new Error(`${path}: la pregunta ${index + 1} tiene datos inválidos.`);
        }
    });
    return test;
}

async function loadTopics(entries) {
    if (!Array.isArray(entries)) {
        throw new Error('El manifiesto debe incluir listas de temas válidas.');
    }

    return Promise.all(entries.map(async entry => {
        if (!entry.title || !entry.test || !Array.isArray(entry.pdfTests)) {
            throw new Error('Cada tema debe incluir un test base y una lista de tests PDF.');
        }

        const [baseTest, ...pdfTests] = await Promise.all([
            loadTest(entry.test),
            ...entry.pdfTests.map(pdfTest => {
                if (!pdfTest.test) {
                    throw new Error(`Falta la ruta del test PDF para ${entry.title}.`);
                }
                return loadTest(pdfTest.test);
            })
        ]);
        return { ...entry, baseTest, pdfTests };
    }));
}

async function loadTests() {
    try {
        const manifestResponse = await fetch('manifest.json');
        if (!manifestResponse.ok) {
            throw new Error(`No se pudo cargar manifest.json (${manifestResponse.status}).`);
        }

        const manifest = await manifestResponse.json();
        if (!Array.isArray(manifest.parteComun) || !Array.isArray(manifest.parteEspecifica) ||
            manifest.parteComun.length + manifest.parteEspecifica.length < 20) {
            throw new Error('El manifiesto debe incluir tests para al menos 20 temas.');
        }

        const [parteComun, parteEspecifica, aranjuez] = await Promise.all([
            loadTopics(manifest.parteComun),
            loadTopics(manifest.parteEspecifica),
            loadTopics(Array.isArray(manifest.aranjuez) ? manifest.aranjuez : [])
        ]);
        testData.parteComun = parteComun;
        testData.parteEspecifica = parteEspecifica;
        testData.aranjuez = aranjuez;
        testsLoaded = true;
    } catch (error) {
        testsLoadError = error;
        console.error('Error al cargar los tests:', error);
    }
}

function showTestsLoadError() {
    if (testsLoadError) {
        alert(`No se pudieron cargar los tests: ${testsLoadError.message}`);
    } else {
        alert('Los tests todavía se están cargando. Inténtalo de nuevo en unos segundos.');
    }
}

// --- EVENT LISTENERS PRINCIPALES ---

document.getElementById('btn-comun').addEventListener('click', () => {
    if (!testsLoaded) {
        showTestsLoadError();
        return;
    }
    showTopicMenu(testData.parteComun, 'Parte Común');
});

document.getElementById('btn-especifica').addEventListener('click', () => {
    if (!testsLoaded) {
        showTestsLoadError();
        return;
    }
    showTopicMenu(testData.parteEspecifica, 'Parte Específica');
});

document.getElementById('btn-aranjuez').addEventListener('click', () => {
    if (!testsLoaded) {
        showTestsLoadError();
        return;
    }
    showTopicMenu(testData.aranjuez, 'Aranjuez');
});

document.getElementById('btn-general').addEventListener('click', () => {
    if (!testsLoaded) {
        showTestsLoadError();
        return;
    }

    const allTests = [...testData.parteComun, ...testData.parteEspecifica]
        .flatMap(topic => [topic.baseTest, ...topic.pdfTests]);
    const allQuestions = allTests.flatMap(test => test.questions);

    if (allQuestions.length < 20) {
        alert('No hay preguntas disponibles para crear el test general.');
        showMenu();
        return;
    }

    const previousGeneralTests = Array.from({ length: 6 }, (_, index) => ({
        title: `Test General ${index + 1} (Examen Simulado)`,
        questions: shuffle(allQuestions).slice(0, 10)
    }));
    const additionalGeneralTests = Array.from({ length: 15 }, (_, index) => ({
        title: `Test General ${index + 7} (Examen Simulado)`,
        questions: shuffle(allQuestions).slice(0, 20)
    }));
    const generalTests = [...previousGeneralTests, ...additionalGeneralTests];
    showGeneralTestMenu(generalTests, 'Test General (Exámenes Simulados)');
});

btnCheck.addEventListener('click', checkAnswer);
btnNext.addEventListener('click', handleNextClick);
btnBack.addEventListener('click', returnToPreviousMenu);
btnOpenPdf.addEventListener('click', openPdfViewer);
btnClosePdf.addEventListener('click', closePdfViewer);
pdfSelect.addEventListener('change', loadSelectedPdf);
document.getElementById('btn-topics-back').addEventListener('click', () => {
    if (currentMenu === 'topic-tests') {
        showTopicMenu(currentPartTopics, currentPartTitle);
    } else {
        showMenu();
    }
});

showMenu();
loadTests();