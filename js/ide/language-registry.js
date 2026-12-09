/**
 * V-SmartApp by VinnerTECH - Multi-Language Registry & Starter Templates
 */
window.SPT = window.SPT || {};

window.SPT.LanguageRegistry = (() => {
  'use strict';

  const LANGUAGES = [
    {
      id: 'html',
      name: 'HTML5 (Web)',
      ext: 'html',
      cmMode: 'htmlmixed',
      engine: 'iframe',
      offline: true,
      inputMethod: 'Browser DOM',
      limitations: 'Runs inside sandboxed iframe (allow-scripts).',
      templates: {
        'Hello World': '<!doctype html>\n<html>\n<body>\n  <h2>Hello V-SmartApp IDE!</h2>\n  <button onclick="console.log(\'Clicked!\')">Click</button>\n</body>\n</html>'
      }
    },
    {
      id: 'css',
      name: 'CSS3',
      ext: 'css',
      cmMode: 'css',
      engine: 'iframe',
      offline: true,
      inputMethod: 'Stylesheet',
      limitations: 'Applied to project HTML in sandboxed Live Preview.',
      templates: {
        'Modern Card': 'body { font-family: system-ui; padding: 20px; background: #f8fafc; }\n.card { background: #fff; padding: 16px; border-radius: 12px; }'
      }
    },
    {
      id: 'javascript',
      name: 'JavaScript (ES6+)',
      ext: 'js',
      cmMode: 'javascript',
      engine: 'worker',
      offline: true,
      inputMethod: 'Pre-supplied stdin (readline/input)',
      limitations: 'Web Worker sandbox (no DOM access; use HTML project for DOM). 5s default timeout.',
      templates: {
        'Hello World': 'console.log("Hello from V-SmartApp JS Worker!");\nconst nums = [10, 20, 30];\nconsole.log("Sum:", nums.reduce((a, b) => a + b, 0));',
        'Variables & Loops': 'for (let i = 1; i <= 5; i++) {\n  console.log(`Square of ${i} = ${i * i}`);\n}',
        'Async / Await': 'async function run() {\n  const res = await Promise.resolve("Async Ready!");\n  console.log(res);\n}\nrun();',
        'Read Stdin': 'const name = input("Enter name: ");\nconsole.log("Welcome,", name || "Guest");'
      }
    },
    {
      id: 'python',
      name: 'Python 3 (WASM)',
      ext: 'py',
      cmMode: 'python',
      engine: 'pyodide',
      offline: 'After runtime cached',
      inputMethod: 'Pre-supplied stdin (input())',
      limitations: 'Pyodide WebAssembly runtime; C-extension packages not built for WASM are unsupported.',
      templates: {
        'Hello World': 'print("Hello from Python 3 WebAssembly!")\nsquares = [x * x for x in range(1, 6)]\nprint("Squares:", squares)',
        'Functions & Classes': 'class Student:\n    def __init__(self, name, score):\n        self.name = name\n        self.score = score\n    def greet(self):\n        return f"{self.name}: {self.score}%"\n\ns = Student("Aarav", 95)\nprint(s.greet())',
        'User Input (stdin)': 'name = input()\nprint(f"Namaste, {name}!")'
      }
    },
    {
      id: 'c',
      name: 'C (GCC)',
      ext: 'c',
      cmMode: 'text/x-csrc',
      engine: 'cloud',
      pistonLang: 'c',
      offline: false,
      inputMethod: 'Pre-supplied stdin (scanf)',
      limitations: 'Requires internet connection (cloud sandbox).',
      templates: {
        'Hello World': '#include <stdio.h>\n\nint main() {\n    printf("Hello from C!\\n");\n    return 0;\n}',
        'Loops & Sum (scanf)': '#include <stdio.h>\n\nint main() {\n    int n = 0, sum = 0;\n    if (scanf("%d", &n) != 1) n = 5;\n    for (int i = 1; i <= n; i++) sum += i;\n    printf("Sum 1..%d = %d\\n", n, sum);\n    return 0;\n}'
      }
    },
    {
      id: 'cpp',
      name: 'C++ (G++)',
      ext: 'cpp',
      cmMode: 'text/x-c++src',
      engine: 'cloud',
      pistonLang: 'c++',
      offline: false,
      inputMethod: 'Pre-supplied stdin (cin)',
      limitations: 'Requires internet connection (cloud sandbox).',
      templates: {
        'Hello & STL Vector': '#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    vector<int> v = {10, 20, 30};\n    int sum = 0;\n    for (int x : v) sum += x;\n    cout << "C++ Vector Sum: " << sum << endl;\n    return 0;\n}',
        'User Input (cin)': '#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string name;\n    getline(cin, name);\n    cout << "Hello, " << (name.empty() ? "Developer" : name) << "!" << endl;\n    return 0;\n}'
      }
    },
    {
      id: 'csharp',
      name: 'C# (.NET)',
      ext: 'cs',
      cmMode: 'text/x-csharp',
      engine: 'cloud',
      pistonLang: 'csharp',
      offline: false,
      inputMethod: 'Pre-supplied stdin (Console.ReadLine)',
      limitations: 'Requires internet connection (cloud sandbox; console .NET subset).',
      templates: {
        'Hello World': 'using System;\n\nclass Program {\n    static void Main() {\n        Console.WriteLine("Hello from C#!");\n    }\n}',
        'ReadLine & Loop': 'using System;\n\nclass Program {\n    static void Main() {\n        string name = Console.ReadLine() ?? "VinnerTECH";\n        Console.WriteLine($"Welcome, {name}!");\n    }\n}'
      }
    },
    {
      id: 'java',
      name: 'Java',
      ext: 'java',
      cmMode: 'text/x-java',
      engine: 'cloud',
      pistonLang: 'java',
      offline: false,
      inputMethod: 'Pre-supplied stdin (Scanner)',
      limitations: 'Requires internet connection (cloud sandbox). Main class must contain main().',
      templates: {
        'Hello World': 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from Java!");\n    }\n}',
        'Scanner Input': 'import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String line = sc.hasNextLine() ? sc.nextLine() : "World";\n        System.out.println("Namaste, " + line);\n    }\n}'
      }
    },
    {
      id: 'php',
      name: 'PHP',
      ext: 'php',
      cmMode: 'application/x-httpd-php',
      engine: 'cloud',
      pistonLang: 'php',
      offline: false,
      inputMethod: 'Pre-supplied stdin (STDIN)',
      limitations: 'Requires internet connection (cloud CLI PHP sandbox).',
      templates: {
        'Hello World': '<?php\necho "Hello from PHP!\\n";\n$arr = [1, 2, 3];\necho "Sum: " . array_sum($arr) . "\\n";\n?>'
      }
    },
    {
      id: 'go',
      name: 'Go',
      ext: 'go',
      cmMode: 'text/x-go',
      engine: 'cloud',
      pistonLang: 'go',
      offline: false,
      inputMethod: 'Pre-supplied stdin (fmt.Scanln)',
      limitations: 'Requires internet connection (cloud sandbox).',
      templates: {
        'Hello World': 'package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello from Go!")\n}'
      }
    },
    {
      id: 'typescript',
      name: 'TypeScript',
      ext: 'ts',
      cmMode: 'javascript',
      engine: 'cloud',
      pistonLang: 'typescript',
      offline: false,
      inputMethod: 'Pre-supplied stdin',
      limitations: 'Requires internet connection (cloud TypeScript runtime).',
      templates: {
        'Typed Interface': 'interface User { name: string; role: string; }\nconst u: User = { name: "VinnerTECH", role: "Architect" };\nconsole.log(`${u.name} - ${u.role}`);'
      }
    },
    {
      id: 'sql',
      name: 'SQL (SQLite)',
      ext: 'sql',
      cmMode: 'text/x-sql',
      engine: 'cloud',
      pistonLang: 'sqlite3',
      offline: false,
      inputMethod: 'SQL Script',
      limitations: 'Requires internet connection (cloud SQLite sandbox).',
      templates: {
        'Create & Query': 'CREATE TABLE items (id INT, name TEXT, price REAL);\nINSERT INTO items VALUES (1, "Pen", 10.5), (2, "Book", 55.0);\nSELECT * FROM items WHERE price > 15;'
      }
    },
    {
      id: 'json',
      name: 'JSON',
      ext: 'json',
      cmMode: 'application/json',
      engine: 'local-json',
      offline: true,
      inputMethod: 'JSON Document',
      limitations: 'Local syntax validation & formatting.',
      templates: {
        'Sample Config': '{\n  "app": "V-SmartApp",\n  "author": "VinnerTECH",\n  "offline": true\n}'
      }
    },
    {
      id: 'xml',
      name: 'XML',
      ext: 'xml',
      cmMode: 'xml',
      engine: 'local-xml',
      offline: true,
      inputMethod: 'XML Document',
      limitations: 'Local well-formedness check via DOMParser.',
      templates: {
        'Sample XML': '<?xml version="1.0" encoding="UTF-8"?>\n<app name="V-SmartApp">\n  <vendor>VinnerTECH</vendor>\n</app>'
      }
    },
    {
      id: 'markdown',
      name: 'Markdown',
      ext: 'md',
      cmMode: 'markdown',
      engine: 'local-md',
      offline: true,
      inputMethod: 'Markdown Preview',
      limitations: 'Renders locally using bundled marked.js.',
      templates: {
        'README': '# V-SmartApp Project\n\n- **Offline-first** PWA\n- Built by *VinnerTECH*'
      }
    }
  ];

  function getAll() {
    return LANGUAGES;
  }

  function getById(id) {
    return LANGUAGES.find((l) => l.id === id) || LANGUAGES[2];
  }

  function detectFromFilename(name = '') {
    const ext = (String(name).split('.').pop() || '').toLowerCase();
    const match = LANGUAGES.find((l) => l.ext === ext || (ext === 'htm' && l.id === 'html') || (ext === 'cc' && l.id === 'cpp'));
    return match || LANGUAGES[2];
  }

  return {
    getAll,
    getById,
    detectFromFilename
  };
})();
