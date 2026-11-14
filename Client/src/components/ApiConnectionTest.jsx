
import { useEffect, useState } from 'react';
import api from '../services/api';

export default function ApiConnectionTest() {
  const [result, setResult] = useState('Testing backend connection...');

  useEffect(() => {
    api.get('/health')
      .then((response) => {
        setResult(JSON.stringify(response, null, 2));
      })
      .catch((error) => {
        setResult(`Connection failed: ${error.message}`);
      });
  }, []);

  return (
    <div className="p-6">
      <h2 className="text-xl font-bold">Backend Connection Test</h2>
      <pre className="mt-4 whitespace-pre-wrap rounded bg-gray-100 p-4 text-sm">
        {result}
      </pre>
    </div>
  );
}
