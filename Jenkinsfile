// Runs the whole suite (good mode + weak mode) and enforces the quality gates.
// No `triggers` block on purpose: the job runs only when started manually ("Build Now").
pipeline {
  agent any

  options {
    timeout(time: 120, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  parameters {
    string(name: 'PASS_RATE_RUNS', defaultValue: '3', description: 'How many times each critical question is asked')
    string(name: 'LLM_MODEL', defaultValue: 'qwen2.5:7b', description: 'Ollama model used by the bot and the judge')
  }

  environment {
    PATH = "/opt/homebrew/bin:/usr/local/bin:${env.PATH}"
    CI = 'true'
    PASS_RATE_RUNS = "${params.PASS_RATE_RUNS}"
    LLM_MODEL = "${params.LLM_MODEL}"
  }

  stages {
    stage('Install') {
      steps {
        sh 'node --version'
        sh 'npm ci'
        sh 'npx playwright install chromium'
      }
    }

    stage('Check local LLM') {
      steps {
        sh 'curl -sf http://localhost:11434/api/version'
        sh 'ollama list | grep -q "${LLM_MODEL}" || ollama pull "${LLM_MODEL}"'
      }
    }

    stage('Run tests (good + weak mode)') {
      steps {
        // Weak-mode failures are EXPECTED, so test failures alone do not stop the build.
        // The quality gates below decide whether the build passes.
        sh 'npx playwright test || true'
      }
    }

    stage('Quality gates') {
      steps {
        sh 'node reporter/checkGates.js'
      }
    }
  }

  post {
    always {
      junit testResults: 'reports/junit.xml', allowEmptyResults: true
      archiveArtifacts artifacts: 'reports/**, playwright-report/**', allowEmptyArchive: true
      script {
        if (fileExists('reports/summary.md')) {
          echo readFile('reports/summary.md')
        }
      }
    }
  }
}
