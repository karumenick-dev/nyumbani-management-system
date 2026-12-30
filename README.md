## nyumbani-management-system
Rent, arrears and residential defect tracker for a small block of units, built with plain JavaScript and a MockAPI backend.

## Live demo link (GitHub Pages)
https://karumenick-dev.github.io/nyumbani-management-system/

## Features list (bullet points)
* Full CRUD Operations: Perform Create, Read, Update (`PUT`), and Delete actions via a RESTful API integration (MockAPI).

* Responsive Design: Adaptable layout built with semantic HTML and a cohesive 3-color palette that scales across mobile, tablet, and desktop screens.

* Input Validation & State Feedback: Checks on unit numbers, names and statuses, with error messages when a request fails.

* Statements: Download the tenant roster and defect history as PDF, and rent payments and arrears as PDF, Excel or CSV.

* Modular JavaScript Architecture: Clean separation of DOM manipulation, network requests, and application logic using ES6 modules.

* Automated Testing: Tests that run the app in a simulated browser with a fake backend, with at least 50% line coverage.

## Technologies used
* HTML: Semantic markup for accessible, clean document structure without embedded script logic.

* CSS: Responsive web design using media queries, modern layout systems, and custom color properties.

* JavaScript: Modular scripting handling DOM interactions, form validation, and asynchronous HTTP calls (`GET`, `POST`, `PUT`, `DELETE`).

* JSON Server: Used early in development to prototype endpoints and structure the sample data (`db.json`).

* MockAPI: Cloud-hosted mock REST API providing persistent data storage for tenants and defects across application reloads.

* Git & GitHub: Version control utilizing feature branches, pull requests, a Project Board, and continuous deployment via GitHub Pages.

* Testing: Node.js's native test runner (`node --test`) with jsdom.

## How to run it locally
You need Node.js 22.12 or newer to run the tests.

1. Clone the repository and open the folder:

   ```bash
   git clone https://github.com/karumenick-dev/nyumbani-management-system.git
   cd nyumbani-management-system
   ```

2. Open `index.html` with the VS Code Live Server extension. Opening the file directly will not work, because the app uses JavaScript modules.

## Running the tests
```bash
npm install
npm test
npm run test:coverage
```
The tests use a fake backend, so they do not change the live data.

## Limitations
This is a portfolio demo. It has no login, so anyone can view and change the records. Use made-up data only.

## One or two sentences on what I learned
Through building this project, I strengthened my understanding of modular JavaScript organization. I also gained practical experience in how to use Figma for creating a wireframe for easier UI/UX design and how to transition a local mock server to cloud-hosted endpoints for live deployment.

## Figma Wireframe Link
https://www.figma.com/design/emC9kqHzezsVF5YfujKMN5/Nyumbani-Management-System-Wireframe?node-id=0-1&t=V7JVk58ssecwNgau-1

## Google Slides Link
https://docs.google.com/presentation/d/15TkdSYiSR2m42_0L2r-Pal7Rv3eMIXnYcswbI04Fcaw/edit?slide=id.p1#slide=id.p1